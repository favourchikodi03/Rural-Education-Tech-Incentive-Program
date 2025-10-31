// vesting.test.ts
import { describe, it, expect, beforeEach } from "vitest";

interface VestingSchedule {
  "total-amount": bigint;
  "claimed-amount": bigint;
  "start-height": bigint;
  "cliff-blocks": bigint;
  "duration-blocks": bigint;
  "last-claim-height": bigint;
}

class VestingMock {
  state: {
    vestingSchedules: Map<string, VestingSchedule>;
    defaultCliff: bigint;
    defaultDuration: bigint;
    admin: string;
  } = {
    vestingSchedules: new Map(),
    defaultCliff: BigInt(100),
    defaultDuration: BigInt(1000),
    admin: "ST1ADMIN",
  };

  caller = "ST1SCHOOL";
  blockHeight = 100;

  rewardDistributed = new Map<string, boolean>();
  claimedRewards = new Map<string, bigint>();

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      vestingSchedules: new Map(),
      defaultCliff: BigInt(100),
      defaultDuration: BigInt(1000),
      admin: "ST1ADMIN",
    };
    this.caller = "ST1SCHOOL";
    this.blockHeight = 100;
    this.rewardDistributed.clear();
    this.claimedRewards.clear();
  }

  isAdmin(): boolean {
    return this.caller === this.state.admin;
  }

  isRewardDistributed(school: string, upgradeId: bigint): boolean {
    return this.rewardDistributed.get(`${school}-${upgradeId}`) || false;
  }

  getVestingSchedule(
    school: string,
    upgradeId: bigint
  ): VestingSchedule | undefined {
    return this.state.vestingSchedules.get(`${school}-${upgradeId}`);
  }

  getVestedAmount(
    school: string,
    upgradeId: bigint
  ): { ok: true; value: bigint } | { ok: false; value: number } {
    const schedule = this.getVestingSchedule(school, upgradeId);
    if (!schedule) return { ok: false, value: 401 };

    const current = BigInt(this.blockHeight);
    const start = schedule["start-height"];
    const cliffEnd = start + schedule["cliff-blocks"];
    const total = schedule["total-amount"];
    const claimed = schedule["claimed-amount"];
    const duration = schedule["duration-blocks"];

    if (current < cliffEnd) return { ok: true, value: BigInt(0) };

    const elapsed = current > cliffEnd ? current - cliffEnd : BigInt(0);
    const totalVested =
      duration > BigInt(0) ? (total * elapsed) / duration : total;
    const vestedNow = totalVested > claimed ? totalVested - claimed : BigInt(0);

    return { ok: true, value: vestedNow };
  }

  initializeVesting(
    school: string,
    upgradeId: bigint,
    amount: bigint
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 400 };
    if (!this.isRewardDistributed(school, upgradeId))
      return { ok: false, value: 402 };
    const key = `${school}-${upgradeId}`;
    if (this.state.vestingSchedules.has(key)) return { ok: false, value: 401 };
    if (amount <= BigInt(0)) return { ok: false, value: 408 };

    this.state.vestingSchedules.set(key, {
      "total-amount": amount,
      "claimed-amount": BigInt(0),
      "start-height": BigInt(this.blockHeight),
      "cliff-blocks": this.state.defaultCliff,
      "duration-blocks": this.state.defaultDuration,
      "last-claim-height": BigInt(0),
    });
    return { ok: true, value: true };
  }

  claimVested(
    upgradeId: bigint
  ): { ok: true; value: bigint } | { ok: false; value: number } {
    const school = this.caller;
    const key = `${school}-${upgradeId}`;
    const schedule = this.state.vestingSchedules.get(key);
    if (!schedule) return { ok: false, value: 401 };

    const vestedResult = this.getVestedAmount(school, upgradeId);
    if (!vestedResult.ok) return vestedResult;
    const vested = vestedResult.value;
    if (vested <= BigInt(0)) return { ok: false, value: 407 };

    this.state.vestingSchedules.set(key, {
      ...schedule,
      "claimed-amount": schedule["claimed-amount"] + vested,
      "last-claim-height": BigInt(this.blockHeight),
    });

    const claimedKey = `${school}-${upgradeId}`;
    this.claimedRewards.set(claimedKey, vested);

    return { ok: true, value: vested };
  }

  setDefaultCliff(
    blocks: bigint
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 400 };
    if (blocks > BigInt(10000)) return { ok: false, value: 405 };
    this.state.defaultCliff = blocks;
    return { ok: true, value: true };
  }

  setDefaultDuration(
    blocks: bigint
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 400 };
    if (blocks <= BigInt(0) || blocks > BigInt(50000))
      return { ok: false, value: 406 };
    this.state.defaultDuration = blocks;
    return { ok: true, value: true };
  }

  updateSchedule(
    school: string,
    upgradeId: bigint,
    cliff: bigint,
    duration: bigint
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 400 };
    const key = `${school}-${upgradeId}`;
    const schedule = this.state.vestingSchedules.get(key);
    if (!schedule) return { ok: false, value: 401 };
    if (cliff > BigInt(10000)) return { ok: false, value: 405 };
    if (duration <= BigInt(0) || duration > BigInt(50000))
      return { ok: false, value: 406 };

    this.state.vestingSchedules.set(key, {
      ...schedule,
      "cliff-blocks": cliff,
      "duration-blocks": duration,
    });
    return { ok: true, value: true };
  }

  emergencyCancel(
    school: string,
    upgradeId: bigint
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 400 };
    const key = `${school}-${upgradeId}`;
    if (!this.state.vestingSchedules.has(key)) return { ok: false, value: 401 };
    this.state.vestingSchedules.delete(key);
    return { ok: true, value: true };
  }

  transferAdmin(
    newAdmin: string
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 400 };
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }
}

describe("vesting", () => {
  let contract: VestingMock;

  beforeEach(() => {
    contract = new VestingMock();
    contract.reset();
  });

  it("initializes vesting after reward distribution", () => {
    contract.caller = "ST1ADMIN";
    contract.rewardDistributed.set("ST1SCHOOL-1", true);
    const result = contract.initializeVesting(
      "ST1SCHOOL",
      BigInt(1),
      BigInt(1000)
    );
    expect(result).toEqual({ ok: true, value: true });
    const schedule = contract.getVestingSchedule("ST1SCHOOL", BigInt(1));
    expect(schedule?.["total-amount"]).toBe(BigInt(1000));
    expect(schedule?.["claimed-amount"]).toBe(BigInt(0));
  });

  it("rejects initialization without reward", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.initializeVesting(
      "ST1SCHOOL",
      BigInt(1),
      BigInt(1000)
    );
    expect(result).toEqual({ ok: false, value: 402 });
  });

  it("claims vested amount after cliff", () => {
    contract.caller = "ST1ADMIN";
    contract.rewardDistributed.set("ST1SCHOOL-1", true);
    contract.initializeVesting("ST1SCHOOL", BigInt(1), BigInt(1000));
    contract.blockHeight = 300;
    contract.caller = "ST1SCHOOL";
    const result = contract.claimVested(BigInt(1));
    expect(result.ok).toBe(true);
    expect(result.value).toBeGreaterThan(BigInt(0));
  });

  it("respects cliff period", () => {
    contract.caller = "ST1ADMIN";
    contract.rewardDistributed.set("ST1SCHOOL-1", true);
    contract.initializeVesting("ST1SCHOOL", BigInt(1), BigInt(1000));
    contract.blockHeight = 150;
    contract.caller = "ST1SCHOOL";
    const result = contract.getVestedAmount("ST1SCHOOL", BigInt(1));
    expect(result).toEqual({ ok: true, value: BigInt(0) });
  });

  it("admin can update schedule", () => {
    contract.caller = "ST1ADMIN";
    contract.rewardDistributed.set("ST1SCHOOL-1", true);
    contract.initializeVesting("ST1SCHOOL", BigInt(1), BigInt(1000));
    const result = contract.updateSchedule(
      "ST1SCHOOL",
      BigInt(1),
      BigInt(50),
      BigInt(500)
    );
    expect(result).toEqual({ ok: true, value: true });
    const schedule = contract.getVestingSchedule("ST1SCHOOL", BigInt(1));
    expect(schedule?.["cliff-blocks"]).toBe(BigInt(50));
  });

  it("emergency cancel removes schedule", () => {
    contract.caller = "ST1ADMIN";
    contract.rewardDistributed.set("ST1SCHOOL-1", true);
    contract.initializeVesting("ST1SCHOOL", BigInt(1), BigInt(1000));
    const result = contract.emergencyCancel("ST1SCHOOL", BigInt(1));
    expect(result).toEqual({ ok: true, value: true });
    expect(contract.getVestingSchedule("ST1SCHOOL", BigInt(1))).toBeUndefined();
  });

  it("sets default cliff and duration", () => {
    contract.caller = "ST1ADMIN";
    contract.setDefaultCliff(BigInt(200));
    contract.setDefaultDuration(BigInt(2000));
    expect(contract.state.defaultCliff).toBe(BigInt(200));
    expect(contract.state.defaultDuration).toBe(BigInt(2000));
  });

  it("transfers admin", () => {
    contract.caller = "ST1ADMIN";
    contract.transferAdmin("ST2ADMIN");
    contract.caller = "ST2ADMIN";
    expect(contract.isAdmin()).toBe(true);
  });
});
