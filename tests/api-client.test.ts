import { settingsApi, settingsFields, type SettingsPayload } from "../services/api/settingsApi.ts";
import assert from "node:assert/strict";
import test from "node:test";
import {
  AxiosError,
  AxiosHeaders,
  type InternalAxiosRequestConfig,
} from "axios";
import axiosInstance from "../services/api/axiosConfig.ts";
import { authApi } from "../services/api/authApi.ts";
import { memberApi } from "../services/api/memberApi.ts";
import { partnerApi } from "../services/api/partnerApi.ts";
import { registrationApi } from "../services/api/registrationApi.ts";
import { ApiError } from "../services/api/apiError.ts";

function response(
  config: InternalAxiosRequestConfig,
  data: unknown,
  status = 200,
) {
  return {
    config,
    data,
    status,
    statusText: String(status),
    headers: new AxiosHeaders(),
  };
}
function reject(
  config: InternalAxiosRequestConfig,
  status: number,
  data: unknown,
  retryAfter?: string,
): never {
  const result = response(config, data, status);
  if (retryAfter) result.headers.set("retry-after", retryAfter);
  throw new AxiosError(
    "Request failed",
    "ERR_BAD_RESPONSE",
    config,
    undefined,
    result,
  );
}

test("partner tier filters fall back across pages when the backend rejects tier", async (t) => {
  const originalAdapter = axiosInstance.defaults.adapter;
  t.after(() => {
    axiosInstance.defaults.adapter = originalAdapter;
  });
  const rows = [
    { id: "legacy-bronze", tier: "bronze" },
    ...Array.from({ length: 99 }, (_, i) => ({
      id: `silver-${i}`,
      tier: "silver",
    })),
    { id: "silver-bronze", tier: "silver", tiers: ["silver", "bronze"] },
    { id: "unranked" },
  ];
  const summary = { totalPartners: rows.length };
  const calls: object[] = [];
  axiosInstance.defaults.adapter = async (config) => {
    assert.equal(config.url, "/association/partners");
    calls.push(config.params);
    if (config.params.tier)
      reject(config, 400, { message: [': Unrecognized key: "tier"'] });
    const { page, limit } = config.params;
    const start = (page - 1) * limit;
    return response(config, {
      data: rows.slice(start, start + limit),
      pagination: { page, limit, total: rows.length },
      summary,
    });
  };
  const filters = {
    search: "Tân Sơn",
    sort: "name",
    isPublished: "true",
  } as const;
  const result = await partnerApi.list({
    ...filters,
    tier: "bronze",
    page: 2,
    limit: 1,
  });
  assert.deepEqual(result.data.map((row) => row.id), ["silver-bronze"]);
  assert.deepEqual(result.pagination, { page: 2, limit: 1, total: 2 });
  assert.deepEqual(result.summary, summary);
  assert.deepEqual(calls, [
    { ...filters, tier: "bronze", page: 2, limit: 1 },
    { ...filters, page: 1, limit: 100 },
    { ...filters, page: 2, limit: 100 },
  ]);
  const unranked = await partnerApi.list({
    ...filters,
    tier: "unranked",
    page: 1,
    limit: 20,
  });
  assert.deepEqual(unranked.data.map((row) => row.id), ["unranked"]);
});

test("partner tier filters use the backend result and preserve unrelated validation errors", async (t) => {
  const originalAdapter = axiosInstance.defaults.adapter;
  t.after(() => {
    axiosInstance.defaults.adapter = originalAdapter;
  });
  const params = { tier: "gold", page: 1, limit: 20, sort: "amount" } as const;
  const calls: object[] = [];
  const payload = {
    data: [{ id: "gold" }],
    pagination: { page: 1, limit: 20, total: 1 },
  };
  axiosInstance.defaults.adapter = async (config) => {
    calls.push(config.params);
    if (config.params.search)
      reject(config, 400, { message: [': Unrecognized key: "search"'] });
    return response(config, payload);
  };
  assert.deepEqual(await partnerApi.list(params), payload);
  await assert.rejects(
    partnerApi.list({ ...params, search: "abc" }),
    /Unrecognized key: "search"/,
  );
  assert.deepEqual(calls, [params, { ...params, search: "abc" }]);
});

test("concurrent 401 requests share one refresh and retry with original payload", async () => {
  let release!: () => void;
  let failuresReady!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const firstFailures = new Promise<void>((resolve) => {
    failuresReady = resolve;
  });
  let failures = 0;
  let refreshes = 0;
  const attempts = new Map<string, number>();
  axiosInstance.defaults.adapter = async (config) => {
    if (config.url === "/auth/refresh") {
      refreshes++;
      await gate;
      return response(config, { data: { expiresIn: 900 } });
    }
    const url = config.url!;
    const count = (attempts.get(url) ?? 0) + 1;
    attempts.set(url, count);
    if (count === 1) {
      if (++failures === 2) failuresReady();
      reject(config, 401, { message: "Expired" });
    }
    if (url.endsWith("/reject")) {
      assert.deepEqual(JSON.parse(config.data), {
        reason: "Cần bổ sung hồ sơ",
      });
      return response(config, { data: { id: "r1", status: "rejected" } });
    }
    return response(config, {
      data: [],
      pagination: { total: 0, page: 1, limit: 100 },
    });
  };
  const pending = Promise.all([
    memberApi.getAll({ page: 1, limit: 100 }),
    registrationApi.reject("r1", "Cần bổ sung hồ sơ"),
  ]);
  await firstFailures;
  release();
  await pending;
  assert.equal(refreshes, 1);
  assert.deepEqual([...attempts.values()], [2, 2]);
});

test("failed refresh rejects original request without a refresh loop", async () => {
  const urls: string[] = [];
  axiosInstance.defaults.adapter = async (config) => {
    urls.push(config.url!);
    reject(config, 401, { message: "Phiên đã hết hạn" });
  };
  await assert.rejects(
    memberApi.getAll(),
    (error: unknown) => error instanceof ApiError && error.statusCode === 401,
  );
  assert.deepEqual(urls, ["/association/members", "/auth/refresh"]);
});

test("a second 401 after refresh stops after one retry", async () => {
  let refreshes = 0;
  let requests = 0;
  axiosInstance.defaults.adapter = async (config) => {
    if (config.url === "/auth/refresh") {
      refreshes++;
      return response(config, { data: {} });
    }
    requests++;
    reject(config, 401, { message: "Unauthorized" });
  };
  await assert.rejects(authApi.getMe(), ApiError);
  assert.equal(refreshes, 1);
  assert.equal(requests, 2);
});

test("login keeps password unchanged and exposes rate-limit retry time", async () => {
  let calls = 0;
  axiosInstance.defaults.adapter = async (config) => {
    calls++;
    assert.equal(config.url, "/auth/admin-login");
    assert.equal(JSON.parse(config.data).password, "  secret  ");
    reject(
      config,
      429,
      { message: ["Thử lại sau", "Quá nhiều yêu cầu"] },
      "30",
    );
  };
  await assert.rejects(
    authApi.login({ username: "admin", password: "  secret  " }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 429 &&
      error.retryAfter === 30 &&
      error.message === "Thử lại sau, Quá nhiều yêu cầu",
  );
  assert.equal(calls, 1);
});

test("incorrect credentials do not trigger refresh", async () => {
  let calls = 0;
  axiosInstance.defaults.adapter = async (config) => {
    calls++;
    assert.equal(config.url, "/auth/admin-login");
    reject(config, 401, { message: "Sai tài khoản hoặc mật khẩu" });
  };
  await assert.rejects(
    authApi.login({ username: "admin", password: "wrong" }),
    ApiError,
  );
  assert.equal(calls, 1);
});

test("updates retain empty values and false so existing fields can be cleared", async () => {
  axiosInstance.defaults.adapter = async (config) => {
    assert.equal(config.baseURL, "/api");
    assert.equal(config.withCredentials, true);
    assert.equal(config.headers.has("Authorization"), false);
    assert.deepEqual(JSON.parse(config.data), { email: "", isBoard: false });
    return response(config, { data: { id: "m1", email: "", isBoard: false } });
  };
  const member = await memberApi.update("m1", { email: "", isBoard: false });
  assert.equal(member.email, "");
});

test("network and timeout failures have readable messages", async () => {
  axiosInstance.defaults.adapter = async (config) => {
    throw new AxiosError("Network Error", "ERR_NETWORK", config);
  };
  await assert.rejects(
    memberApi.getAll(),
    (error: unknown) =>
      error instanceof ApiError &&
      error.statusCode === 0 &&
      error.message.includes("Không kết nối"),
  );
  axiosInstance.defaults.adapter = async (config) => {
    throw new AxiosError("timeout", "ECONNABORTED", config);
  };
  await assert.rejects(memberApi.getAll(), /phản hồi quá lâu/);
});

test("settings transport preserves the introduction video URL including explicit removal", async (t) => {
  const previous = axiosInstance.defaults.adapter;
  t.after(() => { axiosInstance.defaults.adapter = previous; });
  assert.ok(settingsFields.includes("introductionVideoUrl"));
  axiosInstance.defaults.adapter = async config => {
    assert.equal(config.url,"/association/settings");
    const payload=JSON.parse(config.data);
    assert.ok(Object.hasOwn(payload,"introductionVideoUrl"));
    return response(config,{data:{...payload,id:"association",updatedAt:null,updatedBy:null}});
  };
  const data=Object.fromEntries(settingsFields.map(key=>[key,""])) as SettingsPayload;
  data.introductionVideoUrl="https://cdn.example.com/intro.mp4";
  assert.equal((await settingsApi.update(data)).introductionVideoUrl,data.introductionVideoUrl);
  assert.equal((await settingsApi.update({...data,introductionVideoUrl:""})).introductionVideoUrl,"");
});
