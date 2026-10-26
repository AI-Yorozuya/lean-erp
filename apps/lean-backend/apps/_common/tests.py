"""log 遮罩：密碼、token 不會原樣寫進 log。"""
import logging

from django.test import SimpleTestCase

from apps._common.logging import MASK, SensitiveDataFilter, mask


class MaskTests(SimpleTestCase):
    def test_masks_common_shapes(self):
        cases = {
            '{"username": "dev", "password": "dev1234"}': 'dev1234',
            "password=hunter2&username=dev": 'hunter2',
            'Authorization: Bearer abc.def': 'Bearer',
            "{'token': 'xyz789'}": 'xyz789',
        }
        for raw, secret in cases.items():
            self.assertNotIn(secret, mask(raw), raw)
            self.assertIn(MASK, mask(raw), raw)

    def test_leaves_normal_text(self):
        self.assertEqual(mask('使用者 dev 登入成功'), '使用者 dev 登入成功')

    def test_filter_rewrites_record_with_args(self):
        record = logging.LogRecord('x', logging.WARNING, __file__, 1, 'login failed: %s', ({'password': 'pw-123'},), None)
        SensitiveDataFilter().filter(record)
        self.assertNotIn('pw-123', record.getMessage())
