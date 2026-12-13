import { cleanup, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reveal, resetRevealObserver } from '../src/utils/reveal';

type Entry = { target: Element; isIntersecting: boolean };
let instances: MockObserver[] = [];

class MockObserver {
  observed = new Set<Element>();
  constructor(private readonly callback: (entries: Entry[], observer: MockObserver) => void) { instances.push(this); }
  observe(target: Element) { this.observed.add(target); }
  unobserve(target: Element) { this.observed.delete(target); }
  disconnect() { this.observed.clear(); }
  fire(targets: Element[], isIntersecting = true) { this.callback(targets.map((target) => ({ target, isIntersecting })), this); }
}

function List({ ids }: { ids: number[] }) {
  const [tick, setTick] = useState(0);
  return <ul>{ids.map((id) => <li key={id} ref={reveal} data-testid={`row-${id}`} className={tick % 2 ? 'odd' : 'even'}>{id}</li>)}<button type="button" onClick={() => setTick((v) => v + 1)}>rerender</button></ul>;
}

const stubMotion = (reduce: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduce && query.includes('reduce'), media: query, addEventListener() {}, removeEventListener() {} }));

describe('reveal (viewport entrance)', () => {
  beforeEach(() => { instances = []; resetRevealObserver(); stubMotion(false); vi.stubGlobal('IntersectionObserver', MockObserver); });
  afterEach(() => { cleanup(); resetRevealObserver(); vi.unstubAllGlobals(); });

  it('hides items until they enter the viewport, reveals each once and stops observing it', () => {
    const { getByTestId } = render(<List ids={[1, 2, 3]} />);
    const [observer] = instances;
    expect(observer.observed.size).toBe(3);
    expect(getByTestId('row-1')).toHaveAttribute('data-reveal', 'pending');
    observer.fire([getByTestId('row-1')], false);
    expect(getByTestId('row-1')).toHaveAttribute('data-reveal', 'pending');
    observer.fire([getByTestId('row-1'), getByTestId('row-2')]);
    expect(getByTestId('row-1')).toHaveAttribute('data-reveal', 'shown');
    expect(getByTestId('row-1').style.getPropertyValue('--reveal-index')).toBe('0');
    expect(getByTestId('row-2').style.getPropertyValue('--reveal-index')).toBe('1');
    expect(getByTestId('row-3')).toHaveAttribute('data-reveal', 'pending');
    expect(observer.observed.size).toBe(1);
  });

  it('caps the stagger index', () => {
    const { getByTestId } = render(<List ids={[1, 2, 3, 4, 5, 6, 7, 8]} />);
    instances[0].fire([1, 2, 3, 4, 5, 6, 7, 8].map((id) => getByTestId(`row-${id}`)));
    expect(getByTestId('row-8').style.getPropertyValue('--reveal-index')).toBe('5');
  });

  it('stays revealed after re-renders (even when className changes) and only reveals appended items', () => {
    const { getByTestId, getByText, rerender } = render(<List ids={[1]} />);
    instances[0].fire([getByTestId('row-1')]);
    getByText('rerender').click();
    rerender(<List ids={[1, 2]} />);
    expect(getByTestId('row-1')).toHaveAttribute('data-reveal', 'shown');
    expect(getByTestId('row-2')).toHaveAttribute('data-reveal', 'pending');
    expect(instances.length).toBe(1);
  });

  it('shows content untouched when prefers-reduced-motion is set', () => {
    stubMotion(true);
    const { getByTestId } = render(<List ids={[1]} />);
    expect(getByTestId('row-1')).not.toHaveAttribute('data-reveal');
    expect(instances).toHaveLength(0);
  });

  it('shows content untouched when IntersectionObserver is unavailable', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    const { getByTestId } = render(<List ids={[1]} />);
    expect(getByTestId('row-1')).not.toHaveAttribute('data-reveal');
  });

  it('unobserves an item that unmounts before it was revealed', () => {
    const { rerender } = render(<List ids={[1, 2]} />);
    expect(instances[0].observed.size).toBe(2);
    rerender(<List ids={[1]} />);
    expect(instances[0].observed.size).toBe(1);
  });
});
