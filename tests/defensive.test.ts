import { describe, expect, it, vi } from 'vitest';
import { App } from 'obsidian-test-mocks/obsidian';
import { assetName, checkLimits, hasInfoProperty, takeInfoProperty } from '../src/bundle';
import { count } from '../src/writer';
import TextbundleFilesPlugin from '../src/main';
import { ImportModal } from '../src/modal';
import manifest from '../manifest.json';

describe('defensive edge cases', () => {
	it('checkLimits refuses NaN, Infinity, and negative sizes or counts', () => {
		expect(checkLimits(Number.NaN, 0, 0)).toBe('The pack has an invalid size or entry count.');
		expect(checkLimits(-1, 0, 0)).toBe('The pack has an invalid size or entry count.');
		expect(checkLimits(0, Number.POSITIVE_INFINITY, 0)).toBe('The pack has an invalid size or entry count.');
		expect(checkLimits(0, -5, 0)).toBe('The pack has an invalid size or entry count.');
		expect(checkLimits(0, 0, Number.NaN)).toBe('The pack has an invalid size or entry count.');
		expect(checkLimits(0, 0, -10)).toBe('The pack has an invalid size or entry count.');
		expect(checkLimits(100, 2, 200)).toBeNull();
	});

	it('assetName handles Windows backslash paths', () => {
		expect(assetName('sub\\nested\\photo.png')).toBe('photo.png');
		expect(assetName('assets\\dir\\my file.jpg')).toBe('my file.jpg');
		expect(assetName('\\\\')).toBe('asset');
	});

	it('frontmatter helpers handle UTF-8 BOM and preserve BOM', () => {
		const onlyInfo = '\uFEFF---\ntextbundle: {"version":2,"type":"net.daringfireball.markdown"}\n---\n# Hello\n';
		expect(hasInfoProperty(onlyInfo)).toBe(true);
		const removedOnly = takeInfoProperty(onlyInfo);
		expect(removedOnly.info).toEqual({ version: 2, type: 'net.daringfireball.markdown' });
		expect(removedOnly.text).toBe('\uFEFF# Hello\n');

		const withOther = '\uFEFF---\ntextbundle: {"version":2}\ntitle: Demo\n---\nBody\n';
		expect(hasInfoProperty(withOther)).toBe(true);
		const removedOther = takeInfoProperty(withOther);
		expect(removedOther.info).toEqual({ version: 2 });
		expect(removedOther.text).toBe('\uFEFF---\ntitle: Demo\n---\nBody\n');
	});

	it('takeInfoProperty preserves CRLF line endings when removing the first key', () => {
		const crlf = '---\r\ntextbundle: {"version":2}\r\ntitle: Hi\r\n---\r\nBody\r\n';
		const out = takeInfoProperty(crlf);
		expect(out.info).toEqual({ version: 2 });
		expect(out.text).toBe('---\r\ntitle: Hi\r\n---\r\nBody\r\n');
	});

	it('count guards against NaN, Infinity, and negative values', () => {
		expect(count(Number.NaN, 'attachment')).toBe('0 attachments');
		expect(count(-3, 'attachment')).toBe('0 attachments');
		expect(count(Number.POSITIVE_INFINITY, 'attachment')).toBe('0 attachments');
		expect(count(1, 'attachment')).toBe('1 attachment');
		expect(count(2.9, 'attachment')).toBe('2 attachments');
	});

	it('onunload clears modal/pro references and stops post-unload autoImport', async () => {
		const app = App.createConfigured__({ files: { 'a.textpack': 'not-a-zip' } });
		const plugin = new TextbundleFilesPlugin(app as never, manifest as never);
		plugin.settings.autoImport = true;
		plugin.modal = new ImportModal(plugin);
		const closeSpy = vi.spyOn(plugin.modal, 'close');

		plugin.onunload();

		expect(closeSpy).toHaveBeenCalledTimes(1);
		expect(plugin.modal).toBeNull();
		expect(plugin.pro).toBeNull();

		vi.useFakeTimers();
		try {
			const promise = plugin.autoImport('a.textpack');
			await vi.runAllTimersAsync();
			expect(await promise).toBeNull();
		} finally {
			vi.useRealTimers();
		}
	});

	it('ImportModal.selectPicked accepts Windows backslash bundle paths', async () => {
		const app = App.createConfigured__({ files: {} });
		const plugin = new TextbundleFilesPlugin(app as never, manifest as never);
		const modal = new ImportModal(plugin);
		const rows = await modal.selectPicked([
			{ path: 'Note.textbundle\\info.json', file: new Blob(['{"version":2,"type":"net.daringfireball.markdown"}']) },
			{ path: 'Note.textbundle\\text.markdown', file: new Blob(['# From Windows\n']) },
		]);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.error).toBeUndefined();
		expect(rows[0]?.result?.notePath).toBe('Note.md');
	});
});
