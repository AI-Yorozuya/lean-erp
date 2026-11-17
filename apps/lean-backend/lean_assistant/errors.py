class ToolError(Exception):
    def __init__(self, message, choices=None):
        super().__init__(message)
        self.choices = list(choices) if choices else []


class AskUser(ToolError):
    pass


class Denied(ToolError):
    def __init__(self, message, user_message=None, choices=None):
        super().__init__(message, choices)
        self.user_message = user_message or message


class ArgError(ToolError):
    pass
