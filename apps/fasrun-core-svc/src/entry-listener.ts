import type pg from 'pg';

// One dedicated LISTEN connection per process. A socket error can be followed by
// end and a rejected pending query, so retire a given client only once.
export function listenForEntryEvents(
  create: () => pg.Client,
  receive: (notification: pg.Notification) => void,
  warn: () => void,
) {
  let current: pg.Client | undefined;
  let closed = false;
  let retry: NodeJS.Timeout | undefined;
  let delay = 250;
  function start() {
    if (closed) return;
    const client = create();
    current = client;
    function disconnect() {
      if (closed || current !== client) return;
      current = undefined;
      client.off('notification', receive);
      void client.end().catch(() => undefined);
      warn();
      retry = setTimeout(start, delay);
      retry.unref();
      delay = Math.min(30000, delay * 2);
    }
    client.on('error', disconnect);
    client.on('end', disconnect);
    client.on('notification', receive);
    void client
      .connect()
      .then(async () => {
        if (current !== client || closed) return;
        await client.query('LISTEN fasrun_entry');
        if (current === client) delay = 250;
      })
      .catch(disconnect);
  }
  start();
  return async () => {
    closed = true;
    clearTimeout(retry);
    await current?.end().catch(() => undefined);
  };
}
