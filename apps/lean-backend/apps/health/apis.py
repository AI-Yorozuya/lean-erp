from ninja import Router

from apps.health.schemas import HealthSchema

# 公開：存活檢查要在登入之前就打得到。
router = Router(tags=['health'], auth=None)


@router.get('', response=HealthSchema)
def health(request):
    return {'status': 'ok'}
