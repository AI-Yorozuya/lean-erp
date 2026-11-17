from ninja import Schema


class HealthSchema(Schema):
    status: str
