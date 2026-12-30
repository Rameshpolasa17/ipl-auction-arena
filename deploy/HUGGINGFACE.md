# Deploy on Hugging Face Spaces (free, Docker)
1. huggingface.co → New Space → SDK: **Docker** → blank template → visibility Public (or Private for invited friends only).
2. In the Space's **Files** tab, upload everything from this folder (or `git push` to the Space's repo), and make the Space's `README.md` start with exactly:
```
---
title: IPL Auction Arena
sdk: docker
app_port: 7860
---
```
3. Wait for the build (~2-3 min). Your link is `https://<user>-<space>.hf.space`; share `/room/CODE` links from it.
Free Spaces sleep when idle and restart clears saved rooms.

# Deploy on Koyeb (free tier)
1. Push to GitHub, then koyeb.com → Create Service → GitHub → pick the repo → builder **Dockerfile**.
2. Expose port 7860 (HTTP) or set env `PORT=8000` and expose 8000. Health check path: `/healthz`.
3. Deploy. WebSockets work on the default route.
