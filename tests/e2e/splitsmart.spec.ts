import { expect, test } from "@playwright/test";

test.describe("splitsettl. Authenticated Flows", () => {
  test("landing page has no demo section and /dashboard redirects signed-out visitors to /signup", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Good memories/i })
    ).toBeVisible();
    await expect(page.locator("#demo")).toHaveCount(0);

    await page.goto("/dashboard");
    await page.waitForURL(/\/signup/);
    await expect(
      page.getByRole("heading", { name: /Create your account/i })
    ).toBeVisible();
  });

  test("signup unlocks dashboard, group creation, multi-payer expenses, settlements, activity, and account switching", async ({
    page,
  }) => {
    const suffix = Date.now();
    const nehaEmail = `neha.${suffix}@example.com`;
    const kunalEmail = `kunal.${suffix}@example.com`;

    // 1. Register Person 1 to unlock the dashboard
    await page.goto("/signup");
    await page.getByLabel("Full Name").fill("Neha Kapoor");
    await page.getByLabel("Email").fill(nehaEmail);
    await page.getByLabel("Password (min 6 characters)").fill("secret123");
    await page.getByRole("button", { name: "Create Account" }).click();

    await expect(
      page.getByRole("heading", { name: /Welcome back, Neha Kapoor/i })
    ).toBeVisible();

    // 2. Log an expense from Dashboard drawer
    await page
      .locator("main")
      .getByRole("button", { name: /Add Expense/i })
      .first()
      .click();
    await page.getByLabel("Expense amount in INR").fill("160");
    await page.getByLabel("Description").fill("Dashboard Chai");
    await page.getByRole("button", { name: "Save Expense" }).click();
    await expect(page.getByText("Dashboard Chai").first()).toBeVisible();

    // 3. Create group, log & edit multi-payer expense, add member on /groups
    await page.goto("/groups");
    await expect(
      page.getByRole("heading", { name: /Groups & Expenses/i })
    ).toBeVisible();

    await page.getByRole("button", { name: /New Group/i }).click();
    await page.getByLabel("Group name").fill("Goa E2E Trip");
    await page.getByRole("button", { name: "Create Group" }).click();
    await expect(
      page.getByRole("heading", { name: "Goa E2E Trip" })
    ).toBeVisible();

    await page
      .locator("main")
      .getByRole("button", { name: /Add Expense/i })
      .first()
      .click();
    await page.getByLabel("Description").fill("Beach Snacks");
    await page.getByRole("button", { name: /Multiple people paid/i }).click();
    const payerInputs = page.locator('input[aria-label^="Amount paid by"]');
    await payerInputs.nth(0).fill("100");
    await payerInputs.nth(1).fill("100");
    await page.getByRole("button", { name: "Save Expense" }).click();
    await expect(page.getByText("Beach Snacks", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: /Edit Beach Snacks/i }).click();
    await page.getByLabel("Description").fill("Beach Dinner");
    await page.getByRole("button", { name: "Save Changes" }).click();
    await expect(page.getByText("Beach Dinner", { exact: true })).toBeVisible();

    await page.getByRole("tab", { name: /Members/i }).click();
    await page.getByLabel("Add person to group").fill("Kunal");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.locator('input[value="Kunal"]')).toBeVisible();

    // 4. Visit authenticated workspace pages
    await page.goto("/settlements");
    await expect(
      page.getByRole("heading", { name: /Record Payments & Settle Up/i })
    ).toBeVisible();

    await page.goto("/activity");
    await expect(
      page.getByRole("heading", { name: /Activity History & Backups/i })
    ).toBeVisible();
    await expect(page.getByText(/Created group "Goa E2E Trip"/i)).toBeVisible();

    for (const path of ["/analytics", "/assistant", "/scanner", "/settings"]) {
      await page.goto(path);
      await expect(page.locator("body")).not.toBeEmpty();
    }

    // 5. Sign out from Settings and verify Person 2 has an isolated clean account
    await page.goto("/settings");
    await page.locator("main").getByRole("button", { name: /Sign out/i }).click();
    await page.waitForURL(/\/(signup|login)/);

    await page.goto("/signup");
    await page.getByLabel("Full Name").fill("Kunal Verma");
    await page.getByLabel("Email").fill(kunalEmail);
    await page.getByLabel("Password (min 6 characters)").fill("secret456");
    await page.getByLabel(/Start with sample groups/i).uncheck();
    await page.getByRole("button", { name: "Create Account" }).click();

    await expect(
      page.getByRole("heading", { name: /Welcome back, Kunal Verma/i })
    ).toBeVisible();
    await expect(page.getByText("Kunal Verma's First Group")).toBeVisible();

    // 6. Sign back in as Person 1
    await page.goto("/login");
    await page.getByLabel("Email").fill(nehaEmail);
    await page.getByLabel("Password").fill("secret123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(
      page.getByRole("heading", { name: /Welcome back, Neha Kapoor/i })
    ).toBeVisible();
  });
});
