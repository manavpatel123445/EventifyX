import assert from "node:assert/strict";
import { after, test } from "node:test";
import mongoose from "mongoose";
import request from "supertest";
import app from "../utils/app.js";

after(() => mongoose.disconnect());

test("the server says that it is healthy", async () => {
  const res = await request(app).get("/health");
  assert.equal(res.status, 200);
  assert.equal(res.body.status, "healthy");
});

test("a browser from another address can use PATCH", async () => {
  const res = await request(app).options("/api/events/1/cancel").set("Origin", "http://localhost:5173").set("Access-Control-Request-Method", "PATCH");
  assert.match(res.headers["access-control-allow-methods"], /PATCH/);
});
