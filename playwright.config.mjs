import { defineConfig } from "@playwright/test";

const published = process.env.TEST_BASE_URL;
const baseURL = published || "http://127.0.0.1:4173/torre-dos-eletros/";
export default defineConfig({
  testDir:"./tests/browser",
  timeout:35_000,
  workers:2,
  reporter:"list",
  use:{
    baseURL, headless:true, locale:"pt-BR", timezoneId:"America/Sao_Paulo",
    channel:process.platform === "win32" ? "msedge" : undefined,
    screenshot:"only-on-failure",
  },
  projects:[
    { name:"desktop", use:{ viewport:{width:1440,height:1000} } },
    { name:"celular", use:{ viewport:{width:390,height:844}, isMobile:true, hasTouch:true, deviceScaleFactor:1 } },
  ],
  webServer:published ? undefined : {
    command:"node scripts/serve.mjs", url:baseURL, reuseExistingServer:!process.env.CI, timeout:20_000,
  },
});
