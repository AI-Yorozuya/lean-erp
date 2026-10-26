"""列表分頁：每一支列表端點都用這個，不各自手寫。

為什麼一律伺服器端分頁、而且有上限：資料會長大。整張表一次回傳，第一年沒事，第三年一頁就要等好幾秒；
page_size 不設上限，前端傳一個 100000 就等於沒分頁。上限 100（2026-10-26 定；ns-erp 用 50、top-erp 用 500）。

用法（回傳的 dict 直接當 response，schema 寫 `items: list[XxxOut]`、`count: int`）：
    return paginate(qs.order_by('-id'), page, page_size)
qs 要先排好序：沒排序的 queryset 切片，換頁時同一筆可能出現兩次、或一筆都沒出現。
"""
PAGE_SIZE_DEFAULT = 20
PAGE_SIZE_MAX = 100


def paginate(qs, page=1, page_size=PAGE_SIZE_DEFAULT):
    page = max(int(page or 1), 1)
    page_size = max(1, min(int(page_size or PAGE_SIZE_DEFAULT), PAGE_SIZE_MAX))
    start = (page - 1) * page_size
    return {'items': list(qs[start:start + page_size]), 'count': qs.count()}
