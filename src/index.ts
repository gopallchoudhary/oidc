// create a basic express server
import crypto from "node:crypto";
import express from "express";
import { createServer } from "http";
import 'dotenv/config';
import jose from 'node-jose'
import jwt from 'jsonwebtoken'
import { PRIVATE_KEY, PUBLIC_KEY } from "./utils/cert.js";
import path from "path";
import { usersTable } from "./db/schema.js";
import { db } from "./db/index.js";
import { eq } from "drizzle-orm";
import type { JWTClaims } from "./utils/user-token.js";
const app = express();
const port = process.env.PORT || 3000;

app.use(express.json());

app.get("/", (req, res) => res.json({ message: 'Hello from auth server' }));

app.get('/health', (req, res) => res.json({ message: 'server is healthy', healthy: true }));


// OIDC endpoints
app.get("/.well-known/openid-configuration", (req, res) => {
    const issuer = "http://localhost:3000";
    res.json({
        issue: issuer,
        authorization_endpoint: `${issuer}/o/authenticate`,
        userinfo_endpoint: `${issuer}/o/userinfo`,
        jwks_uri: `${issuer}/.well-known/jwks.json`,
    });
});

app.get('/.well-known/jwks.json', async (req, res) => {
    const keys = await jose.JWK.asKey(PUBLIC_KEY, 'pem')
    return res.json({ keys: [keys.toJSON()] })

})

app.get('/o/authenticate', (req, res) => {
    return res.sendFile(path.resolve('public', 'authenticate.html'))
})

app.get('/signup', (req, res) => {
    return res.sendFile(path.resolve('public', 'signup.html'))
})


app.post('/o/authenticate/sign-up', async (req, res) => {
    const { firstName, lastName, email, password } = req.body;
    if (!firstName || !email || !password) {
        return res.status(400).json({ message: 'firstName, email and password are required' });
    }

    // check if user already exists
    const [existing] = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.email, email))
        .limit(1);
    if (existing) {
        return res.status(400).json({ message: 'User already exists' });
    }

    // hash password
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto
        .createHash('sha256')
        .update(password + salt)
        .digest('hex');


    // create user
    await db.insert(usersTable).values({
        firstName,
        lastName: lastName ?? null,
        email,
        password: hash,
        salt,
    })

    res.status(200).json({ ok: true });
})

app.post('/o/authenticate/sign-in', async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        return res.status(400).json({ message: 'email and password are required' });
    }

    // check if user exists
    const [user] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.email, email))
        .limit(1);
    if (!user || !user.password || !user.salt) {
        return res.status(400).json({ message: 'Invalid email or password' });
    }

    // check if password is correct
    const hash = crypto
        .createHash('sha256')
        .update(password + user.salt)
        .digest('hex')

    if (hash !== user.password) {
        return res.status(400).json({ message: 'Invalid email or password' });
    }

    const ISSUER = `http://localhost:${port}`;
    const now = Math.floor(Date.now() / 1000);

    const fullName = [user.firstName, user.lastName]
        .filter((name): name is string => Boolean(name))
        .join(" ");

    const claims: JWTClaims = {
        iss: ISSUER,
        sub: user.id,
        email: user.email,
        email_verified: String(user.emailVerified),
        exp: now + 3600,
        given_name: user.firstName ?? "",
        name: fullName,
        ...(user.lastName ? { family_name: user.lastName } : {}),
        ...(user.profileImageURL ? { picture: user.profileImageURL } : {}),
    };

    const token = jwt.sign(claims, PRIVATE_KEY, { algorithm: "RS256" });

    res.json({ token });

})

app.get('/o/userinfo', async (req, res) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Authorization header is required' });
    }

    const token = authHeader.slice(7);

    let claims: JWTClaims;
    try {
        claims = jwt.verify(token, PUBLIC_KEY, { algorithms: ['RS256'] }) as JWTClaims;
    } catch (error) {
        return res.status(401).json({ message: 'Invalid token' });
    }

    const [user] = await db
        .select()
        .from(usersTable)
        .where(eq(usersTable.id, claims.sub))
        .limit(1);

    if (!user) {
        return res.status(401).json({ message: 'Invalid token' });
    }

    res.json({
        sub: user.id,
        email: user.email,
        email_verified: user.emailVerified,
        name: user.firstName,
        given_name: user.firstName,
        family_name: user.lastName,
        picture: user.profileImageURL,
    });
})

const server = createServer(app);
server.listen(port, () => {
    console.log(`Server is running on port ${port}`);
});