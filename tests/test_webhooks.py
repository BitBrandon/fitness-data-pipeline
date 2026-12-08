import os
import unittest
from unittest import mock

from src.api_server.routes.webhooks import resolve_user_from_token


class ResolveUserFromTokenTest(unittest.TestCase):
    def test_no_secret_configured_rejects_everything(self):
        with mock.patch.dict(os.environ, {"HEVY_WEBHOOK_SECRET": "", "HEVY_DEFAULT_USER": "ana"}):
            self.assertIsNone(resolve_user_from_token("Bearer anything"))
            self.assertIsNone(resolve_user_from_token("Bearer ana:anything"))
            self.assertIsNone(resolve_user_from_token(None))

    def test_single_user_secret(self):
        with mock.patch.dict(os.environ, {"HEVY_WEBHOOK_SECRET": "s3cret", "HEVY_DEFAULT_USER": "Ana"}):
            self.assertEqual(resolve_user_from_token("Bearer s3cret"), "ana")
            self.assertIsNone(resolve_user_from_token("Bearer wrong"))

    def test_multi_user_secret(self):
        with mock.patch.dict(os.environ, {"HEVY_WEBHOOK_SECRET": "s3cret"}):
            self.assertEqual(resolve_user_from_token("Bearer Luis:s3cret"), "luis")
            self.assertIsNone(resolve_user_from_token("Bearer luis:wrong"))

    def test_single_user_without_default_user_is_rejected(self):
        with mock.patch.dict(os.environ, {"HEVY_WEBHOOK_SECRET": "s3cret", "HEVY_DEFAULT_USER": ""}):
            self.assertIsNone(resolve_user_from_token("Bearer s3cret"))


if __name__ == "__main__":
    unittest.main()
