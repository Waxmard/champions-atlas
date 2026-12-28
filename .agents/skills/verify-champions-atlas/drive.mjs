const TIMEOUT = 10_000;
const MAX_FADE = 2_000;
const TABS = ['Browse', 'Saved', 'Wishlist'];
const ACTIONS = ['click', 'fill', 'type', 'check', 'uncheck', 'select'];

export async function start(browser, url = 'http://127.0.0.1:5199') {
  const page = await browser.open({ name: 'verify', app: 'own' });
  await page.emulate({ device: 'iPhone 15' });
  await page.setDialogs('accept');

  const settle = async () => {
    await page.evaluate(async (maxFade) => {
      const fades = document
        .getAnimations()
        .filter(
          (animation) =>
            animation.playState === 'running' &&
            animation.effect?.getComputedTiming().endTime !== Infinity
        )
        .map((animation) => animation.finished);
      await Promise.race([
        Promise.allSettled(fades),
        new Promise((resolve) => setTimeout(resolve, maxFade)),
      ]);
    }, MAX_FADE);
    await page.waitForSelector('dialog[data-closing]', {
      hidden: true,
      timeout: TIMEOUT,
    });
  };

  const onScreen = async () => {
    const { elements } = await page.observe(
      (await page.count('dialog[open]'))
        ? { selector: 'dialog[open]' }
        : { viewportOnly: true }
    );
    return elements
      .filter(({ name }) => name)
      .slice(0, 40)
      .map(({ role, name }) => `${role} "${name.slice(0, 60)}"`)
      .join(', ');
  };

  const waitFor = async (
    selector,
    { state, hidden, timeout = TIMEOUT } = {}
  ) => {
    if (hidden || state === 'hidden' || state === 'detached')
      return page.waitForSelector(selector, { hidden: true, timeout });
    try {
      return await page.waitForSelector(selector, { visible: true, timeout });
    } catch (error) {
      throw new Error(`${error.message}\nOn screen: ${await onScreen()}`, {
        cause: error,
      });
    }
  };

  const actions = Object.fromEntries(
    ACTIONS.map((action) => [
      action,
      async (selector, ...args) => {
        await waitFor(selector);
        await settle();
        return page[action](selector, ...args);
      },
    ])
  );

  return {
    ...page,
    ...actions,
    waitFor,
    waitForSelector: waitFor,
    observe: async (options) => {
      await settle();
      return page.observe(options);
    },
    screenshot: async (options) => {
      await settle();
      return page.screenshot(options);
    },
    nav: (label) =>
      actions.click(
        `nav[aria-label="Main"] a:nth-of-type(${TABS.indexOf(label) + 1})`
      ),
    reset: async ({ keepHelp = false } = {}) => {
      await page.goto(`${url}/favicon.svg`);
      await page.evaluate(async () => {
        localStorage.clear();
        sessionStorage.clear();
        for (const name of ['champions-atlas-teams', 'champions-atlas-catalog'])
          await new Promise((resolve, reject) => {
            const request = indexedDB.deleteDatabase(name);
            request.onsuccess = resolve;
            request.onerror = () => reject(request.error);
            request.onblocked = () =>
              reject(new Error(`${name} is still open`));
          });
      });
      await page.goto(`${url}/`);
      if (keepHelp) return;
      await actions.click('aria/Close');
      await waitFor('dialog[open]', { hidden: true });
    },
  };
}
