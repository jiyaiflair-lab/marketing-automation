from datetime import datetime, timezone
import uuid
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Campaign, ContentItem, User
from ..schemas import (
    ApproverSummaryResponse,
    AuthBootstrapRequest,
    AuthLoginRequest,
    AuthSetupStatusResponse,
    AuthTokenResponse,
    CreateUserRequest,
    UpdateOwnProfileRequest,
    UpdateUserRequest,
    UserResponse,
)
from ..services.auth import (
    create_access_token,
    get_current_user,
    hash_password,
    require_approver,
    resolve_approver,
    verify_password,
)
from ..services.serializers import user_to_response

router = APIRouter(tags=["auth-and-users"])


def _normalize_email(raw: str) -> str:
    cleaned = (raw or "").strip().lower()
    if "@" not in cleaned or "." not in cleaned.split("@")[-1]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Please provide a valid email address.",
        )
    return cleaned


@router.get("/api/auth/setup-status", response_model=AuthSetupStatusResponse)
def auth_setup_status(db: Session = Depends(get_db)):
    user_count = db.query(User).count()
    return AuthSetupStatusResponse(needsSetup=user_count == 0, userCount=user_count)


@router.post("/api/auth/bootstrap", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
def bootstrap_initial_approver(
    payload: AuthBootstrapRequest,
    db: Session = Depends(get_db),
):
    """Creates the first workspace Approver account when no users exist yet."""
    if db.query(User).count() > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Workspace already has users. Ask an Approver to create your account.",
        )

    email = _normalize_email(payload.email)
    user = User(
        user_id=f"usr-{uuid.uuid4().hex[:8]}",
        name=payload.name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role="approver",
        job_title=payload.jobTitle.strip() or "Marketing Lead",
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user)
    return AuthTokenResponse(accessToken=token, user=user_to_response(user))


@router.post("/api/auth/login", response_model=AuthTokenResponse)
def login_user(payload: AuthLoginRequest, db: Session = Depends(get_db)):
    email = _normalize_email(payload.email)
    user = db.query(User).filter(User.email == email).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account has been deactivated by an Approver.",
        )

    token = create_access_token(user)
    return AuthTokenResponse(accessToken=token, user=user_to_response(user))


@router.get("/api/auth/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return user_to_response(current_user)


@router.patch("/api/auth/me", response_model=UserResponse)
def update_me(
    payload: UpdateOwnProfileRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    new_name = payload.name.strip()
    old_name = current_user.name
    current_user.name = new_name
    current_user.job_title = payload.jobTitle.strip()
    if new_name != old_name and current_user.role == "approver":
        db.query(User).filter(User.default_approver_id == current_user.user_id).update(
            {"default_approver_name": new_name}, synchronize_session=False
        )
        db.query(Campaign).filter(Campaign.assigned_approver_id == current_user.user_id).update(
            {"assigned_approver_name": new_name}, synchronize_session=False
        )
        db.query(ContentItem).filter(
            ContentItem.assigned_approver_id == current_user.user_id
        ).update({"assigned_approver_name": new_name}, synchronize_session=False)
    db.commit()
    db.refresh(current_user)
    return user_to_response(current_user)


@router.get("/api/users/approvers", response_model=list[ApproverSummaryResponse])
def list_active_approvers(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Returns active Approvers for Creator/Campaign assignment dropdowns."""
    rows = (
        db.query(User)
        .filter(User.role == "approver", User.is_active.is_(True))
        .order_by(User.name.asc())
        .all()
    )
    return [
        ApproverSummaryResponse(
            user_id=row.user_id,
            name=row.name,
            email=row.email,
            jobTitle=row.job_title or "",
        )
        for row in rows
    ]


@router.get("/api/users", response_model=list[UserResponse])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    rows = db.query(User).order_by(User.created_at.asc()).all()
    return [user_to_response(row) for row in rows]


@router.post("/api/users", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def create_team_user(
    payload: CreateUserRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    email = _normalize_email(payload.email)
    existing = db.query(User).filter(User.email == email).first()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A user with email '{email}' already exists.",
        )

    default_approver_id = None
    default_approver_name = None
    if payload.role == "creator" and payload.defaultApproverId:
        default_approver_id, default_approver_name = resolve_approver(
            db, payload.defaultApproverId
        )

    user = User(
        user_id=f"usr-{uuid.uuid4().hex[:8]}",
        name=payload.name.strip(),
        email=email,
        password_hash=hash_password(payload.password),
        role=payload.role,
        job_title=payload.jobTitle.strip(),
        default_approver_id=default_approver_id,
        default_approver_name=default_approver_name,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user_to_response(user)


@router.patch("/api/users/{user_id}", response_model=UserResponse)
def update_team_user(
    user_id: str,
    payload: UpdateUserRequest,
    db: Session = Depends(get_db),
    _: User = Depends(require_approver),
):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User '{user_id}' was not found.",
        )

    will_be_approver = (payload.role if payload.role is not None else user.role) == "approver"
    will_be_active = payload.isActive if payload.isActive is not None else user.is_active

    if user.role == "approver" and user.is_active and (not will_be_approver or not will_be_active):
        other_active_approvers = (
            db.query(User)
            .filter(
                User.user_id != user.user_id,
                User.role == "approver",
                User.is_active.is_(True),
            )
            .count()
        )
        if other_active_approvers == 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot demote or deactivate the last active Approver.",
            )

    was_active_approver = user.role == "approver" and user.is_active
    old_name = user.name

    if payload.name is not None:
        user.name = payload.name.strip()
    if payload.role is not None:
        user.role = payload.role
    if payload.jobTitle is not None:
        user.job_title = payload.jobTitle.strip()
    if payload.isActive is not None:
        user.is_active = payload.isActive
    if payload.password is not None:
        user.password_hash = hash_password(payload.password)

    if user.role == "approver":
        user.default_approver_id = None
        user.default_approver_name = None
    elif payload.defaultApproverId is not None:
        def_id, def_name = resolve_approver(db, payload.defaultApproverId)
        user.default_approver_id = def_id
        user.default_approver_name = def_name

    # If an active Approver was deactivated or demoted, clear pending/default assignments to them
    if was_active_approver and (not user.is_active or user.role != "approver"):
        db.query(User).filter(User.default_approver_id == user.user_id).update(
            {"default_approver_id": None, "default_approver_name": None},
            synchronize_session=False,
        )
        db.query(Campaign).filter(Campaign.assigned_approver_id == user.user_id).update(
            {"assigned_approver_id": None, "assigned_approver_name": None},
            synchronize_session=False,
        )
        pending_assigned = (
            db.query(ContentItem)
            .filter(
                ContentItem.assigned_approver_id == user.user_id,
                ContentItem.status == "Pending Approval",
            )
            .all()
        )
        now_display = datetime.now().strftime("%b %-d, %Y at %-I:%M %p")
        now_iso = datetime.now(timezone.utc).isoformat()
        for item in pending_assigned:
            item.assigned_approver_id = None
            item.assigned_approver_name = None
            item.activity_history = [
                *(item.activity_history or []),
                {
                    "id": f"act-{uuid.uuid4().hex[:8]}",
                    "actor": "System",
                    "action": "Auto-unassigned approver",
                    "note": f"Previous approver ({old_name}) is no longer active; moved to Any Approver pool",
                    "createdAt": now_display,
                    "timestamp": now_iso,
                },
            ]
    elif user.role == "approver" and user.name != old_name:
        db.query(User).filter(User.default_approver_id == user.user_id).update(
            {"default_approver_name": user.name}, synchronize_session=False
        )
        db.query(Campaign).filter(Campaign.assigned_approver_id == user.user_id).update(
            {"assigned_approver_name": user.name}, synchronize_session=False
        )
        db.query(ContentItem).filter(ContentItem.assigned_approver_id == user.user_id).update(
            {"assigned_approver_name": user.name}, synchronize_session=False
        )

    db.commit()
    db.refresh(user)
    return user_to_response(user)
