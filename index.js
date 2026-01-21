require("dotenv").config();
const sendDM = require("./dm");
const session = require("./session");

const leads = [
  "pet_store_hyderabad",
  "TinyPaws.petShopHyderabad",
  "dog_clinic_india",
];

const message = `Hi 👋 We loved your profile!
We’re Zaanvar, an end-to-end pet service platform. We feature pet shops and their products on our website to help them get more customers.

Would you be interested in being featured on Zaanvar?`;

(async () => {
  try {
    console.log("Starting DM sending process...");
    console.log("Total leads:", leads.length);

    // Login once at the start
    console.log("\nChecking login status...");
    await session.login();

    for (let i = 0; i < leads.length; i++) {
      const user = leads[i];
      try {
        console.log(`\n[${i + 1}/${leads.length}] Sending DM to: ${user}`);
        await sendDM(user, message);
        console.log(`✓ Successfully sent DM to ${user}`);

        // Wait 10 seconds between each DM (except after the last one)
        if (i < leads.length - 1) {
          console.log("Waiting 10 seconds before next DM...");
          await new Promise((r) => setTimeout(r, 10000));
        }
      } catch (err) {
        console.error(`✗ Error sending DM to ${user}:`, err.message);
        // Continue with next user even if one fails
      }
    }

    console.log("\nDM sending process completed!");
  } finally {
    // Close browser at the end
    console.log("Closing browser...");
    await session.closeBrowser();
  }
})();
