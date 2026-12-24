import { describe, expect, it } from 'vitest';
import { launchAgent } from './lib/node-service.js';

describe('macOS node service', () => {
  it('binds the service only to its configuration directory and starts the worker directly', () => {
    const dir = '/Users/alice/Work & Lab/<local>';
    const entry = '/opt/Fasrun CLI/bin/run.js';
    const { label, plist } = launchAgent(dir, entry);
    expect(label).toBe(launchAgent(dir, '/new/run.js').label);
    expect(label).not.toBe(launchAgent(dir + '2', entry).label);
    expect(plist).toContain('<string>' + process.execPath + '</string><string>' + entry + '</string>');
    expect(plist).toContain('<string>node</string><string>service</string><string>run</string>');
    expect(plist).toContain('<string>--output-dir</string><string>/Users/alice/Work &amp; Lab/&lt;local&gt;</string>');
    expect(plist).toContain('<key>RunAtLoad</key><true/>');
    expect(plist).toContain('<key>SuccessfulExit</key><false/>');
    expect(plist).not.toMatch(/token|EnvironmentVariables|\/bin\/sh|node\.key|join-state/);
  });
});
