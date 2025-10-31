// reward-distribution.test.ts
import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  Cl,
  ClarityType,
  cvToValue,
  uintCV,
  someCV,
  noneCV,
} from "@stacks/transactions";

interface RewardTier {
  tokens: bigint;
  "milestone-nft": null | string;
}

interface ClaimedReward {
  amount: bigint;
  claimed: boolean;
  timestamp: bigint;
}

class RewardDistributionMock {
  state: {
    rewardTiers: Map<bigint, RewardTier>;
    claimedRewards: Map<string, ClaimedReward>;
    schoolBalances: Map<string, bigint>;
    totalRewardsDistributed: bigint;
    admin: string;
    tokenBalance: bigint;
  } = {
    rewardTiers: new Map(),
    claimedRewards: new Map(),
    schoolBalances: new Map(),
    totalRewardsDistributed: BigInt(0),
    admin: "ST1ADMIN",
    tokenBalance: BigInt(100000000),
  };

  caller = "ST1SCHOOL";
  blockHeight = 100;

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      rewardTiers: new Map([
        [BigInt(50), { tokens: BigInt(500), "milestone-nft": null }],
        [BigInt(100), { tokens: BigInt(1000), "milestone-nft": null }],
        [BigInt(200), { tokens: BigInt(2500), "milestone-nft": null }],
      ]),
      claimedRewards: new Map(),
      schoolBalances: new Map(),
      totalRewardsDistributed: BigInt(0),
      admin: "ST1ADMIN",
      tokenBalance: BigInt(100000000),
    };
    this.caller = "ST1SCHOOL";
    this.blockHeight = 100;
  }

  isAdmin(): boolean {
    return this.caller === this.state.admin;
  }

  isSchoolRegistered(): boolean {
    return this.caller === "ST1SCHOOL" || this.caller === "ST2SCHOOL";
  }

  isVerifiedUpgrade(school: string, upgradeId: bigint): boolean {
    return (
      upgradeId === BigInt(1) &&
      (school === "ST1SCHOOL" || school === "ST2SCHOOL")
    );
  }

  getRewardTier(speed: bigint): RewardTier | undefined {
    return this.state.rewardTiers.get(speed);
  }

  getClaimedReward(
    school: string,
    upgradeId: bigint
  ): ClaimedReward | undefined {
    return this.state.claimedRewards.get(`${school}-${upgradeId}`);
  }

  getSchoolBalance(school: string): bigint {
    return this.state.schoolBalances.get(school) || BigInt(0);
  }

  distributeReward(
    school: string,
    upgradeId: bigint,
    speed: bigint
  ): { ok: true; value: bigint } | { ok: false; value: number } {
    if (!this.isSchoolRegistered()) return { ok: false, value: 105 };
    if (!this.isVerifiedUpgrade(school, upgradeId))
      return { ok: false, value: 101 };
    if (this.getClaimedReward(school, upgradeId))
      return { ok: false, value: 102 };
    const tier = this.getRewardTier(speed);
    if (!tier) return { ok: false, value: 104 };
    if (tier.tokens <= BigInt(0)) return { ok: false, value: 106 };
    if (this.state.tokenBalance < tier.tokens) return { ok: false, value: 103 };

    this.state.tokenBalance -= tier.tokens;
    const key = `${school}-${upgradeId}`;
    this.state.claimedRewards.set(key, {
      amount: tier.tokens,
      claimed: true,
      timestamp: BigInt(this.blockHeight),
    });
    const current = this.getSchoolBalance(school);
    this.state.schoolBalances.set(school, current + tier.tokens);
    this.state.totalRewardsDistributed += tier.tokens;

    return { ok: true, value: tier.tokens };
  }

  addRewardTier(
    speed: bigint,
    tokens: bigint,
    nft: string | null
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 100 };
    if (speed <= BigInt(0)) return { ok: false, value: 104 };
    if (tokens <= BigInt(0)) return { ok: false, value: 106 };
    this.state.rewardTiers.set(speed, { tokens, "milestone-nft": nft });
    return { ok: true, value: true };
  }

  updateRewardTier(
    speed: bigint,
    tokens: bigint
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 100 };
    const tier = this.state.rewardTiers.get(speed);
    if (!tier) return { ok: false, value: 104 };
    if (tokens <= BigInt(0)) return { ok: false, value: 106 };
    this.state.rewardTiers.set(speed, { ...tier, tokens });
    return { ok: true, value: true };
  }

  removeRewardTier(
    speed: bigint
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 100 };
    this.state.rewardTiers.delete(speed);
    return { ok: true, value: true };
  }

  transferAdmin(
    newAdmin: string
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 100 };
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }

  mintTokens(
    amount: bigint,
    recipient: string
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 100 };
    if (amount <= BigInt(0)) return { ok: false, value: 106 };
    this.state.tokenBalance += amount;
    const current = this.getSchoolBalance(recipient);
    this.state.schoolBalances.set(recipient, current + amount);
    return { ok: true, value: true };
  }

  withdrawBalance(
    amount: bigint
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    const balance = this.getSchoolBalance(this.caller);
    if (amount > balance) return { ok: false, value: 103 };
    this.state.schoolBalances.set(this.caller, balance - amount);
    return { ok: true, value: true };
  }
}

describe("reward-distribution", () => {
  let contract: RewardDistributionMock;

  beforeEach(() => {
    contract = new RewardDistributionMock();
    contract.reset();
  });

  it("distributes reward for 100 Mbps upgrade", () => {
    contract.caller = "ST1SCHOOL";
    const result = contract.distributeReward(
      "ST1SCHOOL",
      BigInt(1),
      BigInt(100)
    );
    expect(result).toEqual({ ok: true, value: BigInt(1000) });
    expect(contract.getSchoolBalance("ST1SCHOOL")).toBe(BigInt(1000));
    expect(contract.getClaimedReward("ST1SCHOOL", BigInt(1))?.amount).toBe(
      BigInt(1000)
    );
  });

  it("rejects unverified upgrade", () => {
    contract.caller = "ST1SCHOOL";
    const result = contract.distributeReward(
      "ST1SCHOOL",
      BigInt(2),
      BigInt(100)
    );
    expect(result).toEqual({ ok: false, value: 101 });
  });

  it("rejects duplicate claim", () => {
    contract.caller = "ST1SCHOOL";
    contract.distributeReward("ST1SCHOOL", BigInt(1), BigInt(100));
    const result = contract.distributeReward(
      "ST1SCHOOL",
      BigInt(1),
      BigInt(100)
    );
    expect(result).toEqual({ ok: false, value: 102 });
  });

  it("adds new reward tier", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.addRewardTier(BigInt(500), BigInt(5000), null);
    expect(result).toEqual({ ok: true, value: true });
    const tier = contract.getRewardTier(BigInt(500));
    expect(tier?.tokens).toBe(BigInt(5000));
  });

  it("updates existing tier", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.updateRewardTier(BigInt(100), BigInt(1500));
    expect(result).toEqual({ ok: true, value: true });
    const tier = contract.getRewardTier(BigInt(100));
    expect(tier?.tokens).toBe(BigInt(1500));
  });

  it("mints tokens to school", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.mintTokens(BigInt(10000), "ST2SCHOOL");
    expect(result).toEqual({ ok: true, value: true });
    expect(contract.getSchoolBalance("ST2SCHOOL")).toBe(BigInt(10000));
  });

  it("withdraws school balance", () => {
    contract.caller = "ST1SCHOOL";
    contract.distributeReward("ST1SCHOOL", BigInt(1), BigInt(100));
    const result = contract.withdrawBalance(BigInt(500));
    expect(result).toEqual({ ok: true, value: true });
    expect(contract.getSchoolBalance("ST1SCHOOL")).toBe(BigInt(500));
  });

  it("transfers admin role", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.transferAdmin("ST2ADMIN");
    expect(result).toEqual({ ok: true, value: true });
    contract.caller = "ST2ADMIN";
    expect(contract.isAdmin()).toBe(true);
  });

  it("tracks total rewards distributed", () => {
    contract.caller = "ST1SCHOOL";
    contract.distributeReward("ST1SCHOOL", BigInt(1), BigInt(50));
    contract.caller = "ST2SCHOOL";
    contract.distributeReward("ST2SCHOOL", BigInt(1), BigInt(100));
    expect(contract.state.totalRewardsDistributed).toBe(BigInt(1500));
  });
});
