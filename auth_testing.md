# Auth Testing Playbook (OpenClawKT)

## Step 1: MongoDB Verification
```
mongosh
use openclawkt
db.users.find({role: "admin"}).pretty()
db.users.findOne({role: "admin"}, {password_hash: 1})
```
Verify:
- bcrypt hash starts with `$2b$`
- indexes on users.email (unique), login_attempts.identifier, password_reset_tokens.expires_at (TTL)

## Step 2: API Testing (cookies-based)
```
curl -c cookies.txt -X POST http://localhost:8001/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"trader@test.com","password":"trader123","name":"Trader"}'

curl -c cookies.txt -X POST http://localhost:8001/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@openclawkt.com","password":"admin123"}'

cat cookies.txt
curl -b cookies.txt http://localhost:8001/api/auth/me
curl -b cookies.txt -X POST http://localhost:8001/api/auth/logout
```

## Auth Endpoints
- POST /api/auth/register
- POST /api/auth/login
- POST /api/auth/logout
- GET  /api/auth/me
- POST /api/auth/refresh
- POST /api/auth/forgot-password
- POST /api/auth/reset-password

Login should set `access_token` and `refresh_token` httpOnly cookies. /me must return the same user using those cookies.
