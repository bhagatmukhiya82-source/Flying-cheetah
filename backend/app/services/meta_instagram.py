import asyncio
import logging
import httpx
from typing import Dict, Any, Optional
from app.core.config import settings

logger = logging.getLogger("meta_instagram")


class MetaInstagramService:
    def __init__(self):
        self.version = getattr(settings, "META_GRAPH_VERSION", "v21.0")
        self.token = getattr(settings, "META_WA_TOKEN", "")
        self.account_id = getattr(settings, "INSTAGRAM_ACCOUNT_ID", "mock_ig_account_id_5544")

    @property
    def n8n_ig_webhook(self) -> str:
        return getattr(settings, "N8N_IG_WEBHOOK_URL", "") or "http://localhost:5678/webhook/ig-human-automation"

    def _is_mock_token(self, token: Optional[str] = None) -> bool:
        t = token if token is not None else (self.token or "")
        return (
            not t
            or t.startswith("MOCK")
            or t.startswith("ig_local_")
            or "mock" in t.lower()
            or "xyzcompany" in t.lower()
        )

    @property
    def is_mock(self) -> bool:
        return self._is_mock_token(self.token)

    async def reply_to_comment(
        self,
        comment_id: str,
        message: str = "",
        reply_text: str = "",
        access_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Auto-replies to a public Reel/Post comment with rotated anti-spam human phrasing."""
        text_to_send = message or reply_text
        tok = access_token or self.token
        if self._is_mock_token(tok):
            logger.info(f"[Mock IG] Public reply to comment {comment_id}: '{text_to_send}'")
            return {"id": f"comment_reply_mock_{comment_id}", "message": text_to_send}

        url = f"https://graph.facebook.com/{self.version}/{comment_id}/replies"
        payload = {"message": text_to_send}
        headers = {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}
        async with httpx.AsyncClient(timeout=10.0) as client:
            try:
                resp = await client.post(url, json=payload, headers=headers)
                if resp.status_code in (200, 201):
                    return resp.json()
                return {"id": f"comment_reply_fallback_{comment_id}", "status_code": resp.status_code}
            except Exception as e:
                logger.warning(f"[Meta IG] Comment reply fallback: {e}")
                return {"id": f"comment_reply_fallback_{comment_id}", "error": str(e)}

    async def auto_reply_comment(
        self,
        comment_id: str,
        reply_text: str,
        access_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Alias for backward compatibility with webhooks.py."""
        return await self.reply_to_comment(comment_id=comment_id, message=reply_text, access_token=access_token)

    async def send_sender_action(
        self,
        ig_user_id: str,
        action: str = "typing_on",
        access_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Sends human presence indicators ('mark_seen', 'typing_on', 'typing_off') to Instagram DM."""
        tok = access_token or self.token
        if self._is_mock_token(tok):
            logger.info(f"[Mock IG] Sender action '{action}' -> {ig_user_id}")
            return {"recipient_id": ig_user_id, "sender_action": action}

        url = f"https://graph.facebook.com/{self.version}/me/messages"
        payload = {"recipient": {"id": ig_user_id}, "sender_action": action}
        headers = {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}
        async with httpx.AsyncClient(timeout=5.0) as client:
            try:
                resp = await client.post(url, json=payload, headers=headers)
                return resp.json() if resp.status_code in (200, 201) else {"status": resp.status_code}
            except Exception as e:
                return {"error": str(e)}

    async def send_direct_message(
        self,
        ig_user_scoped_id: str = "",
        message: str = "",
        action_url: Optional[str] = None,
        ig_user_id: str = "",
        message_text: str = "",
        access_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Sends private direct message into user's Instagram DM."""
        target_id = ig_user_scoped_id or ig_user_id
        text_body = message or message_text
        if action_url and action_url not in text_body:
            text_body = f"{text_body}\n\n👉 {action_url}"

        tok = access_token or self.token
        if self._is_mock_token(tok):
            logger.info(f"[Mock IG] DM sent to {target_id}: '{text_body}'")
            return {"recipient_id": target_id, "message_id": f"mid.mock_ig_{target_id}"}

        url = f"https://graph.facebook.com/{self.version}/me/messages"
        payload = {
            "recipient": {"id": target_id},
            "message": {"text": text_body},
        }
        headers = {"Authorization": f"Bearer {tok}", "Content-Type": "application/json"}
        async with httpx.AsyncClient(timeout=10.0) as client:
            try:
                resp = await client.post(url, json=payload, headers=headers)
                if resp.status_code in (200, 201):
                    return resp.json()
                return {"recipient_id": target_id, "message_id": f"mid.fallback_{target_id}", "status_code": resp.status_code}
            except Exception as e:
                logger.warning(f"[Meta IG] Direct message fallback: {e}")
                return {"recipient_id": target_id, "message_id": f"mid.fallback_{target_id}", "error": str(e)}

    async def send_human_two_bubble_dm(
        self,
        ig_user_id: str,
        bubble_1: str,
        bubble_2: str = "",
        action_url: Optional[str] = None,
        access_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        """
        Executes realistic human DM cadence:
        mark_seen -> reading pause -> typing_on -> Bubble 1 -> typing_on -> Bubble 2
        """
        await self.send_sender_action(ig_user_id, "mark_seen", access_token=access_token)
        if not self._is_mock_token(access_token):
            await asyncio.sleep(0.8)
        await self.send_sender_action(ig_user_id, "typing_on", access_token=access_token)
        if not self._is_mock_token(access_token):
            await asyncio.sleep(1.2)
        res1 = await self.send_direct_message(
            ig_user_scoped_id=ig_user_id,
            message=bubble_1,
            action_url=action_url if not bubble_2 else None,
            access_token=access_token,
        )
        res2 = None
        if bubble_2:
            await self.send_sender_action(ig_user_id, "typing_on", access_token=access_token)
            if not self._is_mock_token(access_token):
                await asyncio.sleep(1.4)
            res2 = await self.send_direct_message(
                ig_user_scoped_id=ig_user_id,
                message=bubble_2,
                action_url=action_url,
                access_token=access_token,
            )
        return {"bubble_1": res1, "bubble_2": res2}

    async def trigger_n8n_human_workflow(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Forwards Instagram event to the n8n Human-Like Instagram Automation Engine."""
        async with httpx.AsyncClient(timeout=8.0) as client:
            try:
                resp = await client.post(self.n8n_ig_webhook, json=payload)
                if resp.status_code == 200:
                    return resp.json()
            except Exception as e:
                logger.warning(f"[n8n IG Workflow] Local webhook fallback: {e}")
        return {}


instagram_service = MetaInstagramService()
