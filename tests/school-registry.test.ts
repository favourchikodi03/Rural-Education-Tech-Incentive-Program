// school-registry.test.ts
import { describe, it, expect, beforeEach } from "vitest";

interface School {
  name: string;
  location: string;
  contact: string;
  "registered-at": bigint;
  status: boolean;
  "is-rural": boolean;
  "upgrade-count": bigint;
}

class SchoolRegistryMock {
  state: {
    schools: Map<string, School>;
    schoolNames: Map<string, string>;
    schoolCounter: bigint;
    admin: string;
  } = {
    schools: new Map(),
    schoolNames: new Map(),
    schoolCounter: BigInt(0),
    admin: "ST1ADMIN",
  };

  caller = "ST1SCHOOL";
  blockHeight = 100;

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      schools: new Map(),
      schoolNames: new Map(),
      schoolCounter: BigInt(0),
      admin: "ST1ADMIN",
    };
    this.caller = "ST1SCHOOL";
    this.blockHeight = 100;
  }

  isAdmin(): boolean {
    return this.caller === this.state.admin;
  }

  isUpgradeVerification(): boolean {
    return this.caller === "ST1UPGRADEVERIF";
  }

  getSchool(school: string): School | undefined {
    return this.state.schools.get(school);
  }

  getSchoolByName(name: string): string | undefined {
    return this.state.schoolNames.get(name);
  }

  isRegistered(school: string): boolean {
    return this.state.schools.has(school);
  }

  registerSchool(
    name: string,
    location: string,
    contact: string
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (this.state.schools.has(this.caller)) return { ok: false, value: 301 };
    if (this.state.schoolNames.has(name)) return { ok: false, value: 301 };
    if (this.state.schoolCounter >= BigInt(10000))
      return { ok: false, value: 307 };
    if (!name || name.length > 100) return { ok: false, value: 303 };
    if (!location || location.length > 100) return { ok: false, value: 304 };
    if (!contact || contact.length > 100) return { ok: false, value: 305 };

    const isRural = location === "rural";
    this.state.schools.set(this.caller, {
      name,
      location,
      contact,
      "registered-at": BigInt(this.blockHeight),
      status: true,
      "is-rural": isRural,
      "upgrade-count": BigInt(0),
    });
    this.state.schoolNames.set(name, this.caller);
    this.state.schoolCounter += BigInt(1);
    return { ok: true, value: true };
  }

  updateSchool(
    name: string,
    location: string,
    contact: string
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    const school = this.state.schools.get(this.caller);
    if (!school) return { ok: false, value: 302 };
    if (!name || name.length > 100) return { ok: false, value: 303 };
    if (!location || location.length > 100) return { ok: false, value: 304 };
    if (!contact || contact.length > 100) return { ok: false, value: 305 };

    if (school.name !== name) {
      this.state.schoolNames.delete(school.name);
      this.state.schoolNames.set(name, this.caller);
    }

    const isRural = location === "rural";
    this.state.schools.set(this.caller, {
      ...school,
      name,
      location,
      contact,
      "is-rural": isRural,
    });
    return { ok: true, value: true };
  }

  deactivateSchool(
    school: string
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 300 };
    const data = this.state.schools.get(school);
    if (!data) return { ok: false, value: 302 };
    this.state.schools.set(school, { ...data, status: false });
    return { ok: true, value: true };
  }

  reactivateSchool(
    school: string
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 300 };
    const data = this.state.schools.get(school);
    if (!data) return { ok: false, value: 302 };
    this.state.schools.set(school, { ...data, status: true });
    return { ok: true, value: true };
  }

  incrementUpgradeCount(
    school: string
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!(this.isAdmin() || this.isUpgradeVerification()))
      return { ok: false, value: 300 };
    const data = this.state.schools.get(school);
    if (!data) return { ok: false, value: 302 };
    this.state.schools.set(school, {
      ...data,
      "upgrade-count": data["upgrade-count"] + BigInt(1),
    });
    return { ok: true, value: true };
  }

  transferAdmin(
    newAdmin: string
  ): { ok: true; value: boolean } | { ok: false; value: number } {
    if (!this.isAdmin()) return { ok: false, value: 300 };
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }
}

describe("school-registry", () => {
  let contract: SchoolRegistryMock;

  beforeEach(() => {
    contract = new SchoolRegistryMock();
    contract.reset();
  });

  it("registers a rural school successfully", () => {
    contract.caller = "ST1SCHOOL";
    const result = contract.registerSchool(
      "Sunrise Primary",
      "rural",
      "admin@sunrise.edu"
    );
    expect(result).toEqual({ ok: true, value: true });
    expect(contract.isRegistered("ST1SCHOOL")).toBe(true);
    const school = contract.getSchool("ST1SCHOOL");
    expect(school?.name).toBe("Sunrise Primary");
    expect(school?.["is-rural"]).toBe(true);
    expect(contract.state.schoolCounter).toBe(BigInt(1));
  });

  it("rejects duplicate registration", () => {
    contract.caller = "ST1SCHOOL";
    contract.registerSchool("School A", "rural", "a@school");
    const result = contract.registerSchool("School A", "rural", "b@school");
    expect(result).toEqual({ ok: false, value: 301 });
  });

  it("rejects duplicate name across schools", () => {
    contract.caller = "ST1SCHOOL";
    contract.registerSchool("Unique School", "rural", "a@school");
    contract.caller = "ST2SCHOOL";
    const result = contract.registerSchool(
      "Unique School",
      "rural",
      "b@school"
    );
    expect(result).toEqual({ ok: false, value: 301 });
  });

  it("updates school info", () => {
    contract.caller = "ST1SCHOOL";
    contract.registerSchool("Old Name", "rural", "old@contact");
    const result = contract.updateSchool("New Name", "rural", "new@contact");
    expect(result).toEqual({ ok: true, value: true });
    const school = contract.getSchool("ST1SCHOOL");
    expect(school?.name).toBe("New Name");
    expect(school?.contact).toBe("new@contact");
  });

  it("detects rural vs urban", () => {
    contract.caller = "ST1SCHOOL";
    contract.registerSchool("Urban Academy", "urban", "u@school");
    const school = contract.getSchool("ST1SCHOOL");
    expect(school?.["is-rural"]).toBe(false);
  });

  it("admin can deactivate school", () => {
    contract.caller = "ST1SCHOOL";
    contract.registerSchool("Test School", "rural", "test@school");
    contract.caller = "ST1ADMIN";
    const result = contract.deactivateSchool("ST1SCHOOL");
    expect(result).toEqual({ ok: true, value: true });
    const school = contract.getSchool("ST1SCHOOL");
    expect(school?.status).toBe(false);
  });

  it("upgrade-verification can increment count", () => {
    contract.caller = "ST1SCHOOL";
    contract.registerSchool("Test", "rural", "t@school");
    contract.caller = "ST1UPGRADEVERIF";
    const result = contract.incrementUpgradeCount("ST1SCHOOL");
    expect(result).toEqual({ ok: true, value: true });
    const school = contract.getSchool("ST1SCHOOL");
    expect(school?.["upgrade-count"]).toBe(BigInt(1));
  });

  it("non-authorized cannot increment count", () => {
    contract.caller = "ST1SCHOOL";
    contract.registerSchool("Test", "rural", "t@school");
    contract.caller = "ST3HACKER";
    const result = contract.incrementUpgradeCount("ST1SCHOOL");
    expect(result).toEqual({ ok: false, value: 300 });
  });

  it("respects max schools limit", () => {
    contract.state.schoolCounter = BigInt(9999);
    contract.caller = "ST1SCHOOL";
    contract.registerSchool("School 9999", "rural", "a@school");
    contract.caller = "ST2SCHOOL";
    const result = contract.registerSchool("School 10000", "rural", "b@school");
    expect(result).toEqual({ ok: false, value: 307 });
  });

  it("transfers admin role", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.transferAdmin("ST2ADMIN");
    expect(result).toEqual({ ok: true, value: true });
    contract.caller = "ST2ADMIN";
    expect(contract.isAdmin()).toBe(true);
  });
});
