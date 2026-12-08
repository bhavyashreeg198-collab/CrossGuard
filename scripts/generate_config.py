"""
CrossGuard — Secure Environment Configuration Generator
Generates a production-ready .env file from .env.example with cryptographically strong secrets.
"""

import os
import secrets

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_FILE = os.path.join(REPO_ROOT, ".env")
ENV_EXAMPLE = os.path.join(REPO_ROOT, ".env.example")


def generate_environment_config(target_file: str = ENV_FILE, force: bool = False) -> bool:
    print("=" * 65)
    print("  CROSSGUARD ENVIRONMENT CONFIGURATION GENERATOR")
    print("=" * 65)

    if os.path.exists(target_file) and not force:
        print(f"[!] Existing .env detected at: {target_file}")
        print("[*] Preserving current configuration. Pass force=True to overwrite.")
        return True

    if not os.path.exists(ENV_EXAMPLE):
        print(f"[ERROR] Template file not found: {ENV_EXAMPLE}")
        return False

    with open(ENV_EXAMPLE, "r", encoding="utf-8") as f:
        template_content = f.read()

    # Generate a cryptographically secure 48-byte token (64 URL-safe characters)
    generated_secret = secrets.token_urlsafe(48)

    configured_content = template_content.replace(
        "REPLACE_WITH_GENERATED_SECRET_KEY_AT_LEAST_32_CHARS",
        generated_secret,
    )

    with open(target_file, "w", encoding="utf-8") as f:
        f.write(configured_content)

    print(f"[+] Successfully generated secure configuration at: {target_file}")
    print("[+] Generated 384-bit cryptographic JWT secret key.")
    print("[*] Security Warning: Ensure .env is never committed to version control.")
    print("=" * 65)
    return True


if __name__ == "__main__":
    generate_environment_config()

