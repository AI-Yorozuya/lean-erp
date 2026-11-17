from dataclasses import dataclass

import httpx2

# 外部限制：chat_template_kwargs（Qwen3 的 enable_thinking 預設是開的）、continue_final_message、add_generation_prompt 是 vLLM 的擴充參數，其他 OpenAI 相容服務收到會默默忽略 https://docs.vllm.ai/en/latest/serving/online_serving/openai_compatible_server/
BACKENDS = ('vllm-qwen', 'openai')


@dataclass
class Config:
    base_url: str = ''
    api_key: str = ''
    model: str = ''
    timeout: float = 120
    backend: str = 'vllm-qwen'
    think_max_tokens: int = 3000
    think_timeout: float = 300
    think_temperature: float = 0.6
    think_presence_penalty: float = 0.0
    disable_thinking: bool = True
    contact: str = '管理員'

    @property
    def qwen(self) -> bool:
        return self.backend == 'vllm-qwen'


class LLMError(Exception):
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
    if not cfg.base_url:
        raise LLMError(f'智能助理還沒接上 AI 伺服器,請聯絡{cfg.contact}。', 'base_url 未設定')
    if cfg.backend not in BACKENDS:
        raise LLMError(f'AI 伺服器設定不對,請聯絡{cfg.contact}。', f'backend 只能是 {BACKENDS},不是 {cfg.backend!r}')
    if continue_final and not cfg.qwen:
        raise LLMError('AI 想太久了,請把問題問得更具體一點,或稍後再試。', f'{cfg.backend} 不支援 continue_final_message')
    body = {
        'model': cfg.model,
        'messages': messages,
        'temperature': 0,
        'max_tokens': max_tokens,
    }
    if tools:
        body['tools'] = tools
        body['tool_choice'] = tool_choice
    if response_format:
        body['response_format'] = response_format
    timeout = None
    if think and cfg.qwen:
        body['chat_template_kwargs'] = {'enable_thinking': True, 'preserve_thinking': True}
        body['max_tokens'] = max_tokens if continue_final else cfg.think_max_tokens
        # 外部限制：Qwen3 思考模式不能用溫度 0（greedy），會一直重複想到上限；取樣照官方建議 https://huggingface.co/Qwen/Qwen3-8B
        body.update(temperature=cfg.think_temperature, top_p=0.95, top_k=20,
                    presence_penalty=cfg.think_presence_penalty)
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
        raise LLMError('這段對話太長了,請按「新對話」重新開始再問。', f'400 {res.text[:300]}')
    if res.status_code >= 500 or res.status_code == 429:
        raise LLMError('AI 忙線中,請稍後再試。', f'{res.status_code} {res.text[:200]}')
    if res.status_code >= 400:
        raise LLMError(f'AI 伺服器回了錯誤,請聯絡{cfg.contact}。', f'{res.status_code} {res.text[:300]}')
    try:
        data = res.json()
        choice = data['choices'][0]
    except (ValueError, KeyError, IndexError, TypeError) as e:
        raise LLMError(f'AI 伺服器回的格式不對,請聯絡{cfg.contact}。', f'{e!r} {res.text[:200]}')
    return {'message': choice['message'], 'usage': data.get('usage') or {},
            'finish_reason': choice.get('finish_reason') or ''}


def health(cfg: Config, client) -> dict:
    if not cfg.base_url:
        return {'configured': False}
    try:
        res = client.get(cfg.base_url.rstrip('/') + '/models', headers=_headers(cfg), timeout=10)
        models = [m.get('id') for m in res.json().get('data', [])] if res.status_code == 200 else []
        return {'configured': True, 'status': res.status_code, 'models': models, 'model': cfg.model}
    except (httpx2.HTTPError, ValueError, AttributeError) as e:
        return {'configured': True, 'status': None, 'error': type(e).__name__}
