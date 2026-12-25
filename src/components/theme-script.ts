/** Where this device's light or dark choice is kept. */
export const THEME_KEY = "theme";

/** Runs before the page is first drawn, so a dark page never flashes white. */
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}`;
