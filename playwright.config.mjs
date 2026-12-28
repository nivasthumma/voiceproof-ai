import {defineConfig} from '@playwright/test';
export default defineConfig({
  workers:1,
  testDir:'./browser', use:{baseURL:'http://127.0.0.1:3987', viewport:{width:390,height:844},
    launchOptions:{executablePath:process.env.BROWSER_EXECUTABLE || undefined}},
  webServer:{command:'node server.mjs',url:'http://127.0.0.1:3987/health',env:{PORT:'3987',ENABLE_LIVE_API:'false'}}
});
