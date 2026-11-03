"""工具丟的三種錯,對話迴圈照種類決定給誰看。"""


class ToolError(Exception):
    """參數有問題 / 找不到資料。給誰看:查詢工具的錯誤回給模型 (它照著改查法或照實說);
    寫入工具出預覽時的錯誤直接給使用者看,要寫成對使用者講的話 —— 參數格式錯用 ArgError。

    choices:選填,對不到清單時的相近候選名稱;前端顯示成可點選的按鈕。
    """

    def __init__(self, message, choices=None):
        super().__init__(message)
        self.choices = list(choices) if choices else []


class AskUser(ToolError):
    """要使用者回答才查得下去 (講的名稱對到好幾個、對不太到):不丟回給模型猜,直接把這句話和候選 (choices,前端變按鈕)
    給使用者。訊息直接給使用者看。"""


class Denied(ToolError):
    """查不到是因為這個人看不到 (權限 / 範圍):這句話就是答案。message 照舊回給模型 (可以帶「照這樣講」這類指示);
    user_message 是直接對使用者講的版本 —— 這一題的查詢全被擋、模型又沒回答時,迴圈直接回它,不回通用的「查不到,請換個問法」
    (ns-erp 全面測試 2026-11-03:權限錯誤被換成通用句,使用者看不到為什麼)。"""

    def __init__(self, message, user_message=None, choices=None):
        super().__init__(message, choices)
        self.user_message = user_message or message


class ArgError(ToolError):
    """參數格式錯 (模型的事,不是使用者的):寫入工具遇到也退回給模型改,不給使用者看
    (「items 參數要是陣列」這種原文不該出現在對話裡)。"""
