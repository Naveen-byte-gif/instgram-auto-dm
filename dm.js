const session = require("./session");
const path = require("path");
const fs = require("fs");

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function sendDM(username, message) {
  try {
    await session.login();
    const page = await session.getPage();

    console.log("Navigating to direct message page...");
    await page.goto("https://www.instagram.com/direct/new/", {
      waitUntil: "networkidle2",
      timeout: 30000
    });
    await delay(3000);

    console.log("Locating user search input...");
    let searchInput = null;
    const searchSelectors = [
      'input[placeholder*="Search"]',
      'input[aria-label*="Search"]',
      'input[role="combobox"]',
      'input[type="text"]'
    ];

    for (let attempt = 0; attempt < 5; attempt++) {
      for (const selector of searchSelectors) {
        try {
          await page.waitForSelector(selector, { timeout: 3000 }).catch(() => {});
          const elements = await page.$$(selector);
          for (const el of elements) {
            const isVisible = await el.evaluate(e => {
              const rect = e.getBoundingClientRect();
              const style = window.getComputedStyle(e);
              return style.display !== 'none' && 
                     style.visibility !== 'hidden' && 
                     style.opacity !== '0' &&
                     rect.width > 0 &&
                     rect.height > 0;
            });
            if (isVisible) {
              const placeholder = await el.evaluate(e => e.getAttribute('placeholder') || '');
              const ariaLabel = await el.evaluate(e => e.getAttribute('aria-label') || '');
              const role = await el.evaluate(e => e.getAttribute('role') || '');
              if (placeholder.toLowerCase().includes('search') || 
                  ariaLabel.toLowerCase().includes('search') ||
                  role === 'combobox') {
                searchInput = el;
                console.log(`Found search input with selector: ${selector}`);
                break;
              }
            }
          }
          if (searchInput) break;
        } catch (e) {
          continue;
        }
      }
      if (searchInput) break;
      await delay(1000);
    }

    if (!searchInput) {
      throw new Error("User search input not found");
    }

    console.log(`Typing username: ${username}...`);
    await searchInput.click();
    await delay(400);
    await searchInput.evaluate(el => {
      el.value = '';
      el.focus();
    });
    await searchInput.type(username, { delay: 120 });
    await delay(3000);

    console.log("Waiting for search results to load...");
    await delay(2000);

    console.log("Clicking first matching user...");
    let userClicked = false;
    
    for (let attempt = 0; attempt < 5; attempt++) {
      userClicked = await page.evaluate((uname) => {
        const allClickable = Array.from(document.querySelectorAll('a, div[role="button"], div[role="link"]'));
        const normalizedUname = uname.toLowerCase();
        
        const userElement = allClickable.find(el => {
          const href = (el.href || '').toLowerCase();
          const text = (el.textContent || '').toLowerCase();
          const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();
          
          const hrefMatch = href.includes(`/${normalizedUname}/`) || 
                          href.includes(`/${normalizedUname}`);
          const textMatch = text.includes(normalizedUname) ||
                          ariaLabel.includes(normalizedUname);
          
          const isUserProfile = hrefMatch || textMatch;
          const isNotPost = !href.includes('/p/') && 
                           !href.includes('/reel/') && 
                           !href.includes('/stories/') &&
                           !href.includes('/tv/');
          
          return isUserProfile && isNotPost;
        });
        
        if (userElement) {
          userElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setTimeout(() => userElement.click(), 150);
          return true;
        }
        return false;
      }, username);
      
      if (userClicked) {
        console.log("User clicked successfully");
        break;
      }
      await delay(1500);
    }

    if (!userClicked) {
      console.log("Trying keyboard navigation fallback...");
      try {
        await page.keyboard.press("ArrowDown");
        await delay(600);
        await page.keyboard.press("Enter");
        userClicked = true;
        await delay(2000);
      } catch (e) {
        throw new Error("Failed to select user from search results");
      }
    }

    console.log("Waiting for user selection to process...");
    await delay(2000);

    console.log("Checking for Next button...");
    let nextClicked = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      nextClicked = await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
        const nextBtn = buttons.find(btn => {
          const text = (btn.textContent || '').trim().toLowerCase();
          return text === 'next' || text.includes('next');
        });
        if (nextBtn) {
          nextBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
          setTimeout(() => nextBtn.click(), 200);
          return true;
        }
        return false;
      });
      
      if (nextClicked) {
        console.log("Next button clicked");
        await delay(3000);
        break;
      }
      await delay(1000);
    }

    if (!nextClicked) {
      console.log("Next button not found - may have navigated directly to DM thread");
      await delay(2000);
    }

    console.log("Waiting for DM thread to load...");
    try {
      await page.waitForFunction(
        () => window.location.href.includes('/direct/t/') || window.location.href.includes('/direct/new/'),
        { timeout: 10000 }
      );
    } catch (e) {
      await delay(3000);
    }
    await delay(2000);

    console.log("Clicking on profile before typing message...");
    const profileClicked = await page.evaluate((uname) => {
      const allClickable = Array.from(document.querySelectorAll('a, div[role="button"], div[role="link"]'));
      const normalizedUname = uname.toLowerCase();
      
      const profileElement = allClickable.find(el => {
        const href = (el.href || '').toLowerCase();
        const text = (el.textContent || '').toLowerCase();
        const ariaLabel = (el.getAttribute('aria-label') || '').toLowerCase();
        
        return href.includes(`/${normalizedUname}/`) || 
               href.includes(`/${normalizedUname}`) ||
               text.includes(normalizedUname) ||
               ariaLabel.includes(normalizedUname);
      });
      
      if (profileElement) {
        profileElement.click();
        return true;
      }
      return false;
    }, username);

    if (profileClicked) {
      console.log("Profile clicked successfully");
      await delay(2000);
      await page.goBack();
      await delay(2000);
    } else {
      console.log("Profile link not found, trying direct navigation...");
      try {
        await page.goto(`https://www.instagram.com/${username}/`, {
          waitUntil: "networkidle2",
          timeout: 15000
        });
        await delay(2000);
        await page.goBack();
        await delay(2000);
      } catch (e) {
        console.log("Could not navigate to profile, continuing...");
      }
    }

    console.log("Locating message input...");
    let messageInput = null;
    const messageSelectors = [
      'div[contenteditable="true"][role="textbox"]',
      'div[contenteditable="true"]',
      'textarea[placeholder*="Message"]',
      'div[role="textbox"]',
      'div[contenteditable="true"][aria-label*="Message"]'
    ];

    for (let attempt = 0; attempt < 5; attempt++) {
      for (const selector of messageSelectors) {
        try {
          await page.waitForSelector(selector, { timeout: 3000 }).catch(() => {});
          const elements = await page.$$(selector);
          for (const el of elements) {
            const isVisible = await el.evaluate(e => {
              const rect = e.getBoundingClientRect();
              const style = window.getComputedStyle(e);
              return style.display !== 'none' && 
                     style.visibility !== 'hidden' && 
                     style.opacity !== '0' &&
                     rect.width > 0 &&
                     rect.height > 0;
            });
            if (isVisible) {
              messageInput = el;
              console.log(`Found message input with selector: ${selector}`);
              break;
            }
          }
          if (messageInput) break;
        } catch (e) {
          continue;
        }
      }
      if (messageInput) break;
      await delay(1500);
    }

    if (!messageInput) {
      const frames = page.frames();
      for (const frame of frames) {
        try {
          for (const selector of messageSelectors) {
            try {
              await frame.waitForSelector(selector, { timeout: 2000 });
              const elements = await frame.$$(selector);
              if (elements.length > 0) {
                messageInput = elements[0];
                page = frame;
                console.log(`Found message input in iframe with selector: ${selector}`);
                break;
              }
            } catch (e) {
              continue;
            }
          }
          if (messageInput) break;
        } catch (e) {
          continue;
        }
      }
    }

    if (!messageInput) {
      throw new Error("Message input not found");
    }

    console.log("Focusing message input...");
    await messageInput.click();
    await delay(600);
    await messageInput.focus();
    await delay(600);

    const imagePath = path.join(__dirname, "uploads", "image.png");
    const imageExists = fs.existsSync(imagePath);

    if (imageExists) {
      console.log("Uploading image...");
      
      const absolutePath = path.resolve(imagePath);
      
      const uploadButton = await page.evaluate(() => {
        const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
        const uploadBtn = buttons.find(btn => {
          const ariaLabel = (btn.getAttribute('aria-label') || '').toLowerCase();
          const svg = btn.querySelector('svg');
          return ariaLabel.includes('photo') || 
                 ariaLabel.includes('image') ||
                 ariaLabel.includes('media') ||
                 ariaLabel.includes('attach') ||
                 svg !== null;
        });
        return uploadBtn !== null;
      });

      if (uploadButton) {
        const fileChooserPromise = page.waitForFileChooser({ timeout: 5000 }).catch(() => null);
        
        await page.evaluate(() => {
          const buttons = Array.from(document.querySelectorAll('button, div[role="button"]'));
          const uploadBtn = buttons.find(btn => {
            const ariaLabel = (btn.getAttribute('aria-label') || '').toLowerCase();
            const svg = btn.querySelector('svg');
            return ariaLabel.includes('photo') || 
                   ariaLabel.includes('image') ||
                   ariaLabel.includes('media') ||
                   ariaLabel.includes('attach') ||
                   svg !== null;
          });
          if (uploadBtn) uploadBtn.click();
        });

        const fileChooser = await fileChooserPromise;
        if (fileChooser) {
          await fileChooser.accept([absolutePath]);
          console.log("Image uploaded successfully via file chooser");
          await delay(4000);
        } else {
          const fileInput = await page.$('input[type="file"]');
          if (fileInput) {
            await fileInput.uploadFile(absolutePath);
            console.log("Image uploaded via file input");
            await delay(4000);
          }
        }
      } else {
        const fileInput = await page.$('input[type="file"]');
        if (fileInput) {
          await fileInput.uploadFile(absolutePath);
          console.log("Image uploaded via direct file input");
          await delay(4000);
        } else {
          const fileChooserPromise = page.waitForFileChooser({ timeout: 3000 }).catch(() => null);
          await messageInput.click();
          await delay(500);
          const fileChooser = await fileChooserPromise;
          if (fileChooser) {
            await fileChooser.accept([absolutePath]);
            console.log("Image uploaded via message input click");
            await delay(4000);
          }
        }
      }
    }

    console.log("Typing message...");
    await messageInput.click();
    await delay(300);
    await messageInput.focus();
    await delay(300);
    await messageInput.type(message, { delay: 90 });
    await delay(1500);

    console.log("Sending message...");
    await page.keyboard.press("Enter");
    await delay(2500);

    console.log(`DM sent successfully to ${username}!`);
    await delay(1000);

    console.log("Clicking zaanvar profile...");
    const zaanvarClicked = await page.evaluate(() => {
      const allLinks = Array.from(document.querySelectorAll('a[href*="/"]'));
      const zaanvarLink = allLinks.find(link => {
        const href = (link.href || '').toLowerCase();
        const text = (link.textContent || '').toLowerCase();
        const ariaLabel = (link.getAttribute('aria-label') || '').toLowerCase();
        return href.includes('/zaanvar') || 
               text.includes('zaanvar') ||
               ariaLabel.includes('zaanvar');
      });
      if (zaanvarLink) {
        zaanvarLink.click();
        return true;
      }
      return false;
    });

    if (zaanvarClicked) {
      console.log("Zaanvar profile clicked");
      await delay(2000);
    } else {
      console.log("Zaanvar profile link not found, navigating to profile...");
      try {
        await page.goto("https://www.instagram.com/zaanvar/", {
          waitUntil: "networkidle2",
          timeout: 15000
        });
        await delay(2000);
      } catch (e) {
        console.log("Could not navigate to zaanvar profile");
      }
    }

  } catch (error) {
    console.error(`Error sending DM to ${username}:`, error.message);
    throw error;
  }
}

module.exports = sendDM;
