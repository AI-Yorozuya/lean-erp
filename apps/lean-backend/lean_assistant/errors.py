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


class ArgError(ToolError):
    """參數格式錯 (模型的事,不是使用者的):寫入工具遇到也退回給模型改,不給使用者看
    (「items 參數要是陣列」這種原文不該出現在對話裡)。"""
