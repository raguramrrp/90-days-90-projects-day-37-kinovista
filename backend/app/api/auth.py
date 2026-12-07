from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.core.security import create_access_token, hash_password, verify_password
from app.models.users import Role, User
from app.schemas import LoginIn, RegisterIn, RoleUpdateIn, TokenOut

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _user_dict(u: User) -> dict:
    return {
        "id": u.id,
        "email": u.email,
        "full_name": u.full_name,
        "phone": u.phone,
        "role": u.role.name if u.role else "CUSTOMER",
        "is_active": u.is_active,
    }


@router.post("/register", response_model=TokenOut, status_code=status.HTTP_201_CREATED)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    existing = db.scalar(select(User).where(User.email == body.email.lower()))
    if existing:
        raise HTTPException(status_code=409, detail="Email is already registered.")
    role = db.scalar(select(Role).where(Role.name == "CUSTOMER"))
    if not role:
        role = Role(name="CUSTOMER", description="Customer")
        db.add(role)
        db.flush()
    user = User(
        email=body.email.lower(),
        full_name=body.full_name,
        phone=body.phone,
        password_hash=hash_password(body.password),
        role_id=role.id,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    user = db.scalar(select(User).options(joinedload(User.role)).where(User.id == user.id))
    token = create_access_token(str(user.id), user.role.name)
    return {"access_token": token, "token_type": "bearer", "user": _user_dict(user)}


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, db: Session = Depends(get_db)):
    user = db.scalar(
        select(User).options(joinedload(User.role)).where(User.email == body.email.lower())
    )
    if not user or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is disabled.")
    token = create_access_token(str(user.id), user.role.name)
    return {"access_token": token, "token_type": "bearer", "user": _user_dict(user)}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return _user_dict(user)


@router.get("/users")
def list_users(
    _admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    users = db.scalars(select(User).options(joinedload(User.role)).order_by(User.id)).all()
    return [_user_dict(u) for u in users]


@router.patch("/users/{user_id}/role")
def update_user_role(
    user_id: int,
    body: RoleUpdateIn,
    _admin: User = Depends(require_roles("ADMIN")),
    db: Session = Depends(get_db),
):
    user = db.scalar(select(User).options(joinedload(User.role)).where(User.id == user_id))
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    role = db.scalar(select(Role).where(Role.name == body.role_name.upper()))
    if not role:
        raise HTTPException(status_code=400, detail="Unknown role.")
    user.role_id = role.id
    user.is_active = body.is_active
    db.commit()
    db.refresh(user)
    user = db.scalar(select(User).options(joinedload(User.role)).where(User.id == user.id))
    return _user_dict(user)
