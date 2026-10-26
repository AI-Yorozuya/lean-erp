"""寫進 log 之前把密碼、token、金鑰遮掉（OWASP A09）。

為什麼要有：top-erp 曾經在正式機的 log 裡看到明碼密碼（commit 48ebab9）——登入失敗時框架把整個 request 印出來，
密碼就跟著進去了。log 會被很多人、很多工具看到，比資料庫還難管。
settings 的 LOGGING 把這個 filter 掛在每一個 handler 上。
"""
import logging
import re

SENSITIVE = ('password', 'passwd', 'secret', 'token', 'api_key', 'apikey', 'authorization', 'cookie', 'sessionid', 'csrftoken')
_PATTERN = re.compile(
    r'(?i)(["\']?(?:%s)["\']?\s*[:=]\s*)(["\']?)([^"\'\s,&}]+)' % '|'.join(SENSITIVE)
)
MASK = '***'


def mask(text):
    return _PATTERN.sub(lambda m: f'{m.group(1)}{m.group(2)}{MASK}', text)


class SensitiveDataFilter(logging.Filter):
    def filter(self, record):
        try:
            message = record.getMessage()
        except Exception:
            return True
        masked = mask(message)
        if masked != message:
            record.msg, record.args = masked, None
        return True
