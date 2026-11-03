"""
OpenAI 相容的 chat completions 用戶端:送 messages (+ tools) 出去、拿回 assistant 那則訊息。對話循環在 loop.py。
專案自己留一支薄的 llm.py:從 settings 組 Config、持有 httpx 用戶端 (測試換掉那支就好)。

訊息格式是 OpenAI 相容的,但思考模式那幾個參數 (chat_template_kwargs 的 enable_thinking / preserve_thinking、
續寫用的 continue_final_message、思考收尾句) 是 vLLM 跑 Qwen 才有的:Config.backend 明講是哪一種後端,
不是 vllm-qwen 就不送這些參數 —— 換成雲端模型時它們會被默默忽略 (思考關不掉、續寫變成重答),
不如明講不支援 (2026-10-31 評估)。
"""
from dataclasses import dataclass

import httpx2

# 後端種類:vllm-qwen = vLLM 跑 Qwen3 系列 (思考開關、續寫、收尾句都支援);openai = 只用標準欄位
BACKENDS = ('vllm-qwen', 'openai')


@dataclass
class Config:
    base_url: str = ''
    api_key: str = ''
    model: str = ''
    timeout: float = 120
    backend: str = 'vllm-qwen'
    # 思考模式 (先想再答):第一次只給思考預算;用完由對話迴圈接收尾句再續寫 (think.py);只有 vllm-qwen 支援
    think_max_tokens: int = 3000
    think_timeout: float = 300
    think_temperature: float = 0.6
    think_presence_penalty: float = 0.0
    disable_thinking: bool = True      # 不是思考的那幾步明講不要想 (Qwen 系列預設會想)
    contact: str = '管理員'             # 錯誤訊息叫員工找誰

    @property
    def qwen(self) -> bool:
        return self.backend == 'vllm-qwen'


class LLMError(Exception):
    """叫模型失敗;user_message 是給員工看的一句話。"""

    def __init__(self, user_message: str, detail: str = ''):
        super().__init__(detail or user_message)
        self.user_message = user_message


def new_client(cfg: Config):
    return httpx2.Client(timeout=httpx2.Timeout(cfg.timeout, connect=10))


def _headers(cfg: Config) -> dict:
    return {'Authorization': f'Bearer {cfg.api_key}'} if cfg.api_key else {}


def chat(cfg: Config, client, messages: list[dict], tools: list[dict] | None = None, max_tokens: int = 2500,
         response_format: dict | None = None, tool_choice: str = 'auto', think: bool = False,
         continue_final: bool = False) -> dict:
    """回 {'message': {...assistant 訊息...}, 'usage': {...}, 'finish_reason': str}

    think=True:這一步開思考,思考預算 (token)、等待秒數用 cfg.think_*;想的內容 vLLM 另外放,不會混進回答。
    continue_final=True:messages 最後一則是寫到一半的 assistant (含思考),讓模型從那裡接著寫 (思考預算用完時)。
    """
    if not cfg.base_url:
        raise LLMError(f'智能助理還沒接上 AI 伺服器,請聯絡{cfg.contact}。', 'base_url 未設定')
    if cfg.backend not in BACKENDS:
        raise LLMError(f'AI 伺服器設定不對,請聯絡{cfg.contact}。', f'backend 只能是 {BACKENDS},不是 {cfg.backend!r}')
    if continue_final and not cfg.qwen:
        # 續寫 (接著寫到一半的回答) 只有 vLLM 支援;別的後端會把半句當成新的一則重答 → 當成失敗,讓 think.py 走退路
        raise LLMError('AI 想太久了,請把問題問得更具體一點,或稍後再試。', f'{cfg.backend} 不支援 continue_final_message')
    body = {
        'model': cfg.model,
        'messages': messages,
        'temperature': 0,
        'max_tokens': max_tokens,
    }
    if tools:
        body['tools'] = tools
        body['tool_choice'] = tool_choice  # required = 這一步一定要叫工具 (vLLM 走結構化輸出,格式一定對)
    if response_format:
        body['response_format'] = response_format
    timeout = None
    if think and cfg.qwen:
        # preserve_thinking:叫完工具、被系統提醒之後,前幾步想的還在 (Qwen 官方建議用工具時開)
        body['chat_template_kwargs'] = {'enable_thinking': True, 'preserve_thinking': True}
        # 第一次只給思考預算;用完了由對話迴圈接官方收尾句再續寫,不讓它一路想下去
        body['max_tokens'] = max_tokens if continue_final else cfg.think_max_tokens
        # 取樣照 Qwen3 官方建議的思考模式 (溫度 0 + 不罰重複會想到上限空等)
        body.update(temperature=cfg.think_temperature, top_p=0.95, top_k=20,
                    presence_penalty=cfg.think_presence_penalty)
        # 不開 vLLM 的 repetition_detection:長的單號清單會被當成重複、回答尾巴被切掉;思考打轉靠思考預算 + 收尾句擋
        timeout = httpx2.Timeout(cfg.think_timeout, connect=10)
    elif cfg.disable_thinking and cfg.qwen:
        body['chat_template_kwargs'] = {'enable_thinking': False}
    if continue_final:
        body.update(continue_final_message=True, add_generation_prompt=False)
    url = cfg.base_url.rstrip('/') + '/chat/completions'
    try:
        res = client.post(url, json=body, headers=_headers(cfg), **({'timeout': timeout} if timeout else {}))
    except httpx2.TimeoutException as e:
        raise LLMError('AI 想太久了,請把問題問得更具體一點,或稍後再試。', repr(e))
    except httpx2.HTTPError as e:
        raise LLMError(f'助理暫時連不上 AI 伺服器,請稍後再試;一直不行請聯絡{cfg.contact}。', repr(e))
    if res.status_code in (401, 403):
        raise LLMError(f'AI 伺服器的金鑰不對,請聯絡{cfg.contact}。', f'{res.status_code} {res.text[:200]}')
    if res.status_code == 400:
        # 多半是對話太長 (超過模型一次讀得下的量)
        raise LLMError('這段對話太長了,請按「新對話」重新開始再問。', f'400 {res.text[:300]}')
    if res.status_code >= 500 or res.status_code == 429:
        raise LLMError('AI 忙線中,請稍後再試。', f'{res.status_code} {res.text[:200]}')
    if res.status_code >= 400:
        # 其他 4xx (404 模型名稱不對、422 參數不對):也轉成看得懂的錯 (ns-erp 第三次評估:原本 raise_for_status 丟出 httpx 的錯)
        raise LLMError(f'AI 伺服器回了錯誤,請聯絡{cfg.contact}。', f'{res.status_code} {res.text[:300]}')
    try:
        data = res.json()
        choice = data['choices'][0]
    except (ValueError, KeyError, IndexError, TypeError) as e:
        raise LLMError(f'AI 伺服器回的格式不對,請聯絡{cfg.contact}。', f'{e!r} {res.text[:200]}')
    return {'message': choice['message'], 'usage': data.get('usage') or {},
            'finish_reason': choice.get('finish_reason') or ''}


def health(cfg: Config, client) -> dict:
    """給管理員看:設定了沒、連得到嗎、模型名稱。"""
    if not cfg.base_url:
        return {'configured': False}
    try:
        res = client.get(cfg.base_url.rstrip('/') + '/models', headers=_headers(cfg), timeout=10)
        models = [m.get('id') for m in res.json().get('data', [])] if res.status_code == 200 else []
        return {'configured': True, 'status': res.status_code, 'models': models, 'model': cfg.model}
    except Exception as e:
        return {'configured': True, 'status': None, 'error': type(e).__name__}
