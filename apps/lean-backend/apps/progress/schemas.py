from ninja import Schema


class JobSchema(Schema):
    id: int
    name: str
    status: str
    status_display: str
    trigger: str
    trigger_display: str
    progress: int
    message: str
    started_at: str | None = None
    completed_at: str | None = None
    elapsed_seconds: float | None = None

    @staticmethod
    def resolve_status_display(obj):
        return obj.get_status_display()

    @staticmethod
    def resolve_trigger_display(obj):
        return obj.get_trigger_display()

    @staticmethod
    def resolve_started_at(obj):
        return obj.started_at.isoformat() if obj.started_at else None

    @staticmethod
    def resolve_completed_at(obj):
        return obj.completed_at.isoformat() if obj.completed_at else None
