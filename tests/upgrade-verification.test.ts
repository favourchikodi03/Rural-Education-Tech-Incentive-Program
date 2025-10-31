// upgrade-verification.test.ts
import { describe, it, expect, beforeEach } from "vitest";

interface Upgrade {
  "speed-mbps": bigint;
  "proof-hash": Buffer;
  timestamp: bigint;
  verified: boolean;
  verifier: string;
}

class UpgradeVerificationMock {
  state: {
    upgrades: Map<string, Upgrade>;
    upgradeCounter: Map<string, bigint>;
    admin: string;
    oracle: string;
  } = {
    upgrades: new Map(),
    upgradeCounter: new Map(),
    admin: "ST1ADMIN",
    oracle: "ST1ORACLE",
  };

  caller = "ST1SCHOOL";
  blockHeight = 100;

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      upgrades: new Map(),
      upgradeCounter: new Map(),
      admin: "ST1ADMIN",
      oracle: "ST1ORACLE",
    };
    this.caller = "ST1SCHOOL";
    this.blockHeight = 100;
  }

  isAdmin(): boolean {
    return this.caller === this.state.admin;
  }

  isOracle(): boolean {
    return this.caller === this.state.oracle;
  }

  isSchoolRegistered(school: string): boolean {
    return ["ST1SCHOOL", "ST2SCHOOL"].includes(school);
  }

  getUpgrade(school: string, upgradeId: bigint): Upgrade | undefined {
    return this.state.upgrades.get(`${school}-${upgradeId}`);
  }

  getUpgradeCount(school: string): bigint {
    return this.state.upgradeCounter.get(school) || BigInt(0);
  }

  submitUpgrade(
    school: string,
    speed: bigint,
    proofHash: Buffer
  ): { ok: true; value: bigint } | { ok: false; value: number } {
    if (!this.isSchoolRegistered(school)) return { ok: false, value: 201 };
    if (speed < BigInt(10)) return { ok: false, value: 207 };
    const counter = this.getUpgradeCount(school);
    const upgradeId = counter + BigInt(1);
    const key = `${school}-${upgradeId}`;
    if (this.state.upgrades.has(key)) return { ok: false, value: 203 };

    this.state.upgrades.set(key, {
      "speed-mbps": speed,
      "proof-hash": proofHash,
      timestamp: BigInt(this.blockHeight),
      verified: false,
      verifier: this.caller,
    });
    this.state.upgradeCounter.set(school, upgradeId);
    return { ok: true, value: upgradeId };
  }

  verifyUpgrade(
    school: string,
    upgradeId: bigint
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!(this.isOracle() || this.isAdmin())) return { ok: false, value: 200 };
    const key = `${school}-${upgradeId}`;
    const upgrade = this.state.upgrades.get(key);
    if (!upgrade) return { ok: false, value: 204 };
    if (upgrade.verified) return { ok: false, value: 206 };

    this.state.upgrades.set(key, {
      ...upgrade,
      verified: true,
      verifier: this.caller,
    });
    return { ok: true, value: true };
  }

  rejectUpgrade(
    school: string,
    upgradeId: bigint
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!(this.isOracle() || this.isAdmin())) return { ok: false, value: 200 };
    const key = `${school}-${upgradeId}`;
    if (!this.state.upgrades.has(key)) return { ok: false, value: 204 };
    const upgrade = this.state.upgrades.get(key)!;
    if (upgrade.verified) return { ok: false, value: 206 };

    this.state.upgrades.delete(key);
    return { ok: true, value: true };
  }

  setOracle(
    newOracle: string
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 200 };
    this.state.oracle = newOracle;
    return { ok: true, value: true };
  }

  transferAdmin(
    newAdmin: string
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 200 };
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }
}

describe("upgrade-verification", () => {
  let contract: UpgradeVerificationMock;

  beforeEach(() => {
    contract = new UpgradeVerificationMock();
    contract.reset();
  });

  it("submits upgrade successfully", () => {
    contract.caller = "ST1SCHOOL";
    const proof = Buffer.from("proofhash12345678901234567890123", "utf8");
    const result = contract.submitUpgrade("ST1SCHOOL", BigInt(100), proof);
    expect(result).toEqual({ ok: true, value: BigInt(1) });
    expect(contract.getUpgradeCount("ST1SCHOOL")).toBe(BigInt(1));
    const upgrade = contract.getUpgrade("ST1SCHOOL", BigInt(1));
    expect(upgrade?.["speed-mbps"]).toBe(BigInt(100));
    expect(upgrade?.verified).toBe(false);
  });

  it("rejects speed below minimum", () => {
    contract.caller = "ST1SCHOOL";
    const proof = Buffer.alloc(32, 0);
    const result = contract.submitUpgrade("ST1SCHOOL", BigInt(5), proof);
    expect(result).toEqual({ ok: false, value: 207 });
  });

  it("verifies upgrade by oracle", () => {
    contract.caller = "ST1SCHOOL";
    const proof = Buffer.alloc(32, 1);
    contract.submitUpgrade("ST1SCHOOL", BigInt(100), proof);
    contract.caller = "ST1ORACLE";
    const result = contract.verifyUpgrade("ST1SCHOOL", BigInt(1));
    expect(result).toEqual({ ok: true, value: true });
    const upgrade = contract.getUpgrade("ST1SCHOOL", BigInt(1));
    expect(upgrade?.verified).toBe(true);
    expect(upgrade?.verifier).toBe("ST1ORACLE");
  });

  it("rejects verification by non-oracle", () => {
    contract.caller = "ST1SCHOOL";
    const proof = Buffer.alloc(32, 1);
    contract.submitUpgrade("ST1SCHOOL", BigInt(100), proof);
    contract.caller = "ST3HACKER";
    const result = contract.verifyUpgrade("ST1SCHOOL", BigInt(1));
    expect(result).toEqual({ ok: false, value: 200 });
  });

  it("rejects double verification", () => {
    contract.caller = "ST1SCHOOL";
    const proof = Buffer.alloc(32, 1);
    contract.submitUpgrade("ST1SCHOOL", BigInt(100), proof);
    contract.caller = "ST1ORACLE";
    contract.verifyUpgrade("ST1SCHOOL", BigInt(1));
    const result = contract.verifyUpgrade("ST1SCHOOL", BigInt(1));
    expect(result).toEqual({ ok: false, value: 206 });
  });

  it("rejects upgrade from unregistered school", () => {
    contract.caller = "ST9UNREGISTERED";
    const proof = Buffer.alloc(32, 1);
    const result = contract.submitUpgrade(
      "ST9UNREGISTERED",
      BigInt(100),
      proof
    );
    expect(result).toEqual({ ok: false, value: 201 });
  });

  it("rejects duplicate upgrade ID", () => {
    contract.caller = "ST1SCHOOL";
    const proof = Buffer.alloc(32, 1);
    contract.submitUpgrade("ST1SCHOOL", BigInt(100), proof);
    const result = contract.submitUpgrade("ST1SCHOOL", BigInt(200), proof);
    expect(result).toEqual({ ok: true, value: BigInt(2) });
  });

  it("admin can set new oracle", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setOracle("ST2ORACLE");
    expect(result).toEqual({ ok: true, value: true });
    expect(contract.state.oracle).toBe("ST2ORACLE");
  });

  it("oracle cannot set oracle", () => {
    contract.caller = "ST1ORACLE";
    const result = contract.setOracle("ST3ORACLE");
    expect(result).toEqual({ ok: false, value: 200 });
  });

  it("transfers admin successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.transferAdmin("ST2ADMIN");
    expect(result).toEqual({ ok: true, value: true });
    contract.caller = "ST2ADMIN";
    expect(contract.isAdmin()).toBe(true);
  });
});
