import { patternIdFromUrl, withPatternId } from './pattern-id.utils';

describe('pattern ids', () => {
  it('takes the GUID that ends a Kegel URL', () => {
    expect(patternIdFromUrl('https://patternlibrary.kegel.net/pattern/0404b357-cf52-ec11-8c62-000d3a5afd36')).toBe(
      '0404b357-cf52-ec11-8c62-000d3a5afd36',
    );
    expect(patternIdFromUrl('https://patternlibrary.kegel.net/pattern/abc/')).toBe('abc');
  });

  it('takes the id of a custom pattern, which has no url', () => {
    expect(withPatternId({ id: '6f1c2f7e-8a59-4b8e-9d0a-0d1c6d2b9b11', url: null }).id).toBe('6f1c2f7e-8a59-4b8e-9d0a-0d1c6d2b9b11');
  });

  it("keeps a custom pattern's UUID as it is", () => {
    expect(patternIdFromUrl('6f1c2f7e-8a59-4b8e-9d0a-0d1c6d2b9b11')).toBe('6f1c2f7e-8a59-4b8e-9d0a-0d1c6d2b9b11');
  });

  it('prefers the id the API sent, and fills it in for patterns saved before', () => {
    expect(withPatternId({ id: 'x', url: 'https://patternlibrary.kegel.net/pattern/y' }).id).toBe('x');
    expect(withPatternId({ url: 'https://patternlibrary.kegel.net/pattern/y', title: 'Y' })).toEqual({
      id: 'y',
      url: 'https://patternlibrary.kegel.net/pattern/y',
      title: 'Y',
    });
  });
});
