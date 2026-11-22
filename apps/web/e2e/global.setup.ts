import { test as setup } from '@playwright/test';
import { hook } from './helpers';

/** Every run starts from default settings and the seeded stock (the e2e database persists). */
setup('reset the e2e store', async ({ request }) => {
  await hook(request, '/reset');
});
