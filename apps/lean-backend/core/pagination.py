PAGE_SIZE_DEFAULT = 20
PAGE_SIZE_MAX = 100


def paginate(qs, page=1, page_size=PAGE_SIZE_DEFAULT):
    page = max(int(page or 1), 1)
    page_size = max(1, min(int(page_size or PAGE_SIZE_DEFAULT), PAGE_SIZE_MAX))
    start = (page - 1) * page_size
    return {'items': list(qs[start:start + page_size]), 'count': qs.count()}
