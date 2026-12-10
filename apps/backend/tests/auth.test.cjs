const { beforeAll, afterAll, test, expect } = require("@jest/globals");
const request = require("supertest");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { randomUUID } = require("node:crypto");
const { PrismaClient } = require("@prisma/client");
const { PrismaPg } = require("@prisma/adapter-pg");

const domain = randomUUID() + ".example.test";
const password = "a long test passphrase";
test("login normalizes email and issues the registration response shape", async () => {
  const data = registration("login");
  const registered = await register(data).expect(201);
  const res = await request(app).post("/api/auth/login").send({email:" "+data.email.toUpperCase()+" ",password}).expect(200);
  expect(res.body.data).toEqual({user:registered.body.data.user,tokenType:"Bearer",expiresIn:900,accessToken:expect.any(String)});
  expect(jwt.verify(res.body.data.accessToken,config.jwtSecret).sub).toBe(registered.body.data.user.id);
});
test("unknown user and incorrect password have the same public failure",async()=>{
  const data=registration("bad-login");
  await register(data).expect(201);
  for(const email of [data.email,"absent@"+domain]){
    const res=await request(app).post("/api/auth/login").send({email,password:"wrong"}).expect(401);
    expect(res.body).toEqual({error:{code:"INVALID_CREDENTIALS",message:"Invalid email or password."}});
  }
});
test("login rejects malformed email and oversized bcrypt input",async()=>{
  for(const body of [{email:"bad",password},{email:"a@"+domain,password:"a".repeat(73)}]){
    await request(app).post("/api/auth/login").send(body).expect(400);
  }
});
test.each(["/api/events","/api/events/search","/api/bookings/me"])("protected route %s requires an authenticated user",async path=>{
  const res=await request(app).get(path).expect(401);
  expect(res.body.error.code).toBe("UNAUTHENTICATED");
});
test("protected routes reject malformed, expired, wrongly scoped, and incorrectly signed tokens", async()=>{
  const id=randomUUID();
  const valid={algorithm:"HS256",issuer:"event-booking-api",audience:"event-booking-spa",subject:id,expiresIn:900};
  const sign=(options,secret=config.jwtSecret)=>jwt.sign({},secret,{...valid,...options});
  for(const token of ["malformed",sign({expiresIn:-1}),sign({audience:"different"}),sign({issuer:"different"}),sign({},"another test signing key"),sign({algorithm:"HS384"})]){
    await request(app).get("/api/bookings/me").set("Authorization","Bearer "+token).expect(401);
  }
});
test("admin authorization uses the current database role and rejects a deleted user",async()=>{
  const express=require("express");
  const {authenticate,requireAdmin}=await import("../dist/auth/authorization.js");
  const {handleError}=await import("../dist/errors.js");
  const probe=express();
  probe.post("/admin",authenticate(db,config.jwtSecret),requireAdmin,(_req,res)=>res.sendStatus(204));
  probe.use(handleError);
  const response=await register(registration("role")).expect(201);
  const {accessToken,user}=response.body.data;
  const action=()=>request(probe).post("/admin").set("Authorization","Bearer "+accessToken);
  await action().expect(403);
  await db.user.update({where:{id:user.id},data:{role:"ADMIN"}});
  await action().expect(204);
  await db.user.update({where:{id:user.id},data:{role:"USER"}});
  await action().expect(403);
  await db.user.delete({where:{id:user.id}});
  await action().expect(401);
});
const registration = (prefix) => ({
  name: "Ticket Buyer",
  email: prefix + "@" + domain,
  password,
});
const config = {
  jwtSecret: process.env.JWT_SECRET,
  corsOrigin: "http://localhost:5173",
};
let db, app;
beforeAll(async () => {
  db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.TEST_DATABASE_URL }),
  });
  const { createApp } = await import("../dist/app.js");
  app = createApp(db, config);
});
afterAll(async () => {
  if (db) {
    await db.user.deleteMany({ where: { email: { endsWith: "@" + domain } } });
    await db.$disconnect();
  }
});
const register = (body) => request(app).post("/api/auth/register").send(body);

test("registration persists a bcrypt hash and returns a signed bearer token and safe user", async () => {
  const data = registration("register");
  const res = await register({
    ...data,
    email: " " + data.email.toUpperCase() + " ",
  }).expect(201);
  const stored = await db.user.findUniqueOrThrow({
    where: { email: data.email },
  });
  expect(await bcrypt.compare(password, stored.passwordHash)).toBe(true);
  expect(res.body.data.user).toEqual({
    id: stored.id,
    name: data.name,
    email: data.email,
    role: "USER",
  });
  expect(res.body.data).toMatchObject({ tokenType: "Bearer", expiresIn: 900 });
  const claims = jwt.verify(res.body.data.accessToken, config.jwtSecret, {
    algorithms: ["HS256"],
    issuer: "event-booking-api",
    audience: "event-booking-spa",
  });
  expect(claims.sub).toBe(stored.id);
  expect(claims.exp - claims.iat).toBe(900);
});
test.each([
  { name: " " },
  { email: "bad" },
  { password: "short" },
  { password: "🙂".repeat(19) },
  { role: "ADMIN" },
  { password: undefined },
])("registration rejects invalid fields %j", async (fields) => {
  const data = registration(randomUUID());
  const res = await register({ ...data, ...fields }).expect(400);
  expect(res.body.error.code).toBe("INVALID_INPUT");
  expect(await db.user.count({ where: { email: data.email } })).toBe(0);
});
test("concurrent registrations for the same normalized email create one user", async () => {
  const data = registration("duplicate");
  const results = await Promise.all([
    register(data),
    register({ ...data, email: data.email.toUpperCase() }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  expect(results.find((r) => r.status === 409).body.error.code).toBe(
    "EMAIL_TAKEN",
  );
  expect(await db.user.count({ where: { email: data.email } })).toBe(1);
});
