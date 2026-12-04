// Regression tests for _js/power-engine.js against G*Power-style reference values.
// Run with: node --test tests/
//
// Reference sample sizes were computed independently in R (qf/pf, noncentral F)
// with the G*Power 3.1 formulas, alpha = .05, power = .80, f = .25:
//   between effect:  lambda = f^2 * N * m / (1 + (m - 1) * rho),  df2 = N - groups
//   within effect:   lambda = f^2 * N * m / (1 - rho),            df2 = (N - groups) * (m - 1)
// where m is the number of repeated measurements per participant (m = 1 without within factors).
// The engine may round N up to a multiple of the between-subject cells, so the expected
// result is the smallest N reaching .80 power, plus at most (cells - 1).

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadEngine() {
    const context = { console: console };
    context.window = context;
    context.self = context;
    vm.createContext(context);
    for (const file of ["statistics.min.js", "power-engine.js"]) {
        const source = fs.readFileSync(path.join(__dirname, "..", "_js", file), "utf8");
        vm.runInContext(source, context, { filename: file });
    }
    return context.StudyPowerEngine;
}

const engine = loadEngine();

function factor(name, levels, type) {
    return {
        name: name,
        levels: Array.from({ length: levels }, (_, index) => name + (index + 1)),
        type: type,
    };
}

function requiredN(factors, extraOptions) {
    const result = engine.estimateSampleSizeForAnova(
        Object.assign({ factors: factors, effectSizeF: 0.25, alpha: 0.05, targetPower: 0.8 }, extraOptions),
    );
    return result.minimumN;
}

function assertWithinCellRounding(actual, reference, cells) {
    assert.ok(
        actual >= reference && actual <= reference + cells - 1,
        "expected N in [" + reference + ", " + (reference + cells - 1) + "], got " + actual,
    );
}

test("one-way between, k = 3 matches G*Power (159)", () => {
    assert.equal(requiredN([factor("A", 3, "b")]), 159);
});

test("one-way within, m = 3, rho = .5 matches G*Power (28)", () => {
    assert.equal(requiredN([factor("W", 3, "w")], { withinCorrelation: 0.5 }), 28);
});

test("2x2 between-subjects design needs N = 128 per effect", () => {
    assertWithinCellRounding(requiredN([factor("A", 2, "b"), factor("B", 2, "b")]), 128, 4);
});

test("2x3 between-subjects design needs N = 158 for the 3-level effect", () => {
    assertWithinCellRounding(requiredN([factor("A", 2, "b"), factor("B", 3, "b")]), 158, 6);
});

test("pure between-subjects designs do not depend on the repeated-measures correlation", () => {
    const factors = [factor("A", 2, "b"), factor("B", 2, "b")];
    assert.equal(requiredN(factors, { withinCorrelation: 0.2 }), requiredN(factors, { withinCorrelation: 0.8 }));
});

test("2b x 4w mixed design: between effect needs N = 81 at rho = .5", () => {
    assertWithinCellRounding(requiredN([factor("G", 2, "b"), factor("W", 4, "w")], { withinCorrelation: 0.5 }), 81, 2);
});

test("an explicit rho = 0 is honoured instead of falling back to the default", () => {
    assert.equal(requiredN([factor("W", 3, "w")], { withinCorrelation: 0 }), 53);
});

test("the exact one-way within API also honours rho = 0 (N = 53)", () => {
    const result = engine.estimateSampleSizeOneWayWithinExact({
        effectSizeF: 0.25,
        alpha: 0.05,
        targetPower: 0.8,
        numberOfMeasurements: 3,
        corrAmongRepMeasures: 0,
        epsilon: 1,
    });
    assert.equal(result.sampleSize, 53);
});

test("paired t-test honours rho = 0: d = .5 gives dz = .354 and N = 65", () => {
    const result = engine.estimateTTestModel({ cohenD: 0.5, alpha: 0.05, targetPower: 0.8, paired: true, withinCorrelation: 0 });
    assert.equal(result.minimumN, 65);
});

test("omitting rho still uses the documented default of .5 (paired d = .5 gives N = 34)", () => {
    const result = engine.estimateTTestModel({ cohenD: 0.5, alpha: 0.05, targetPower: 0.8, paired: true });
    assert.equal(result.minimumN, 34);
});
