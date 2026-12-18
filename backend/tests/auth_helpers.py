import uuid

from app.database import SessionLocal
from app.models import User
from app.services.auth import create_access_token, hash_password


def get_or_create_user_headers(
    *,
    email: str = "approver@marketflow.test",
    name: str = "Test Approver",
    role: str = "approver",
) -> dict[str, str]:
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email).first()
        if not user:
            user = User(
                user_id=f"usr-{uuid.uuid4().hex[:8]}",
                name=name,
                email=email,
                password_hash=hash_password("TestPass123!"),
                role=role,
                job_title="Lead" if role == "approver" else "Writer",
                is_active=True,
            )
            db.add(user)
            db.commit()
            db.refresh(user)
        elif user.role != role or not user.is_active:
            user.role = role
            user.is_active = True
            db.commit()
            db.refresh(user)

        token = create_access_token(user)
        return {"Authorization": f"Bearer {token}"}
    finally:
        db.close()
