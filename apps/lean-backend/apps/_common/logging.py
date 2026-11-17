import logging
import re

SENSITIVE = ('password', 'passwd', 'secret', 'token', 'api_key', 'apikey', 'authorization', 'cookie', 'sessionid', 'csrftoken')
_PATTERN = re.compile(
    r'(?i)(["\']?(?:' + '|'.join(SENSITIVE) + r')["\']?\s*[:=]\s*)(["\']?)([^"\'\s,&}]+)'
)
MASK = '***'


def mask(text):
    return _PATTERN.sub(lambda m: f'{m.group(1)}{m.group(2)}{MASK}', text)


class SensitiveDataFilter(logging.Filter):
    def filter(self, record):
        try:
            message = record.getMessage()
        except (TypeError, ValueError):
            return True
        masked = mask(message)
        if masked != message:
            record.msg, record.args = masked, None
        return True
