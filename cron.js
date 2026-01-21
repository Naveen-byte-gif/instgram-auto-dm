const cron = require("node-cron");
require("dotenv").config();
const sendDM = require("./dm");

const leads = ["pet_store_hyderabad", "petshop_bangalore", "dog_clinic_india"];

const message = `Hi 👋  
We are onboarding pet stores on *Zaanvar* 🐶🐱  
Free registration + more customers.  
Interested?`;

// Function to send DMs to all leads
async function sendDMsToLeads() {
  console.log("Auto DM started at", new Date().toLocaleString());
  
  for (const user of leads) {
    try {
      console.log("Sending DM to:", user);
      await sendDM(user, message);
      console.log(`Successfully sent DM to ${user}`);
      
      // Wait 2 minutes between each DM to avoid rate limiting
      if (user !== leads[leads.length - 1]) {
        console.log("Waiting 2 minutes before next DM...");
        await new Promise((r) => setTimeout(r, 120000));
      }
    } catch (err) {
      console.error(`Error sending DM to ${user}:`, err.message);
    }
  }
  
  console.log("Auto DM process completed at", new Date().toLocaleString());
}

// Every day at 10 AM
cron.schedule("0 10 * * *", () => {
  sendDMsToLeads();
});

// Run immediately if you want to test (comment out in production)
// sendDMsToLeads();
