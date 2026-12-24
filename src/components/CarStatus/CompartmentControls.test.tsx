import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { CarStateProvider, useCar } from '../../state/CarStateContext';
import { initialCarState } from '../../state/carState';
import { NO_ANCHORS, setCompartmentAnchors } from '../VehicleModel/compartmentAnchors';
import { Pedals } from './CarStatus';
import { CompartmentControls } from './CompartmentControls';

afterEach(() => {
  act(() => setCompartmentAnchors(NO_ANCHORS));
});

// The first two lines run to the lids; the third is the charge port's.
const leaderLines = () =>
  [...document.querySelectorAll<SVGLineElement>('.compartmentLeaders line')].slice(0, 2);

test('the leader lines stay hidden until the car reports where its lids are', () => {
  render(
    <CarStateProvider initialState={initialCarState}>
      <CompartmentControls />
    </CarStateProvider>,
  );

  expect(leaderLines().map((line) => line.style.visibility)).toEqual(['hidden', 'hidden']);
});

test('each label hangs above its part, reading away from a line down to it', () => {
  render(
    <CarStateProvider initialState={initialCarState}>
      <CompartmentControls />
    </CarStateProvider>,
  );
  const root = document.querySelector<HTMLElement>('.carModelStatus')!;
  vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 100));
  const frunk = screen.getByRole('button', { name: /Frunk/ });
  const trunk = screen.getByRole('button', { name: /Trunk/ });
  Object.defineProperty(trunk, 'offsetWidth', { configurable: true, value: 60 });

  act(() =>
    setCompartmentAnchors({
      frunk: { x: 100, y: 300 },
      trunk: { x: 395, y: 280 },
      chargePort: null,
      roof: { x: 250, y: 200 },
      frunkLabel: { x: 100, y: 150 },
      // Below the roofline, so it is raised to it.
      trunkLabel: { x: 395, y: 260 },
      lockIcon: { x: 250, y: 120 },
      roofLine: { x: 250, y: 190 },
    }),
  );
  const [frunkLine, trunkLine] = leaderLines();
  expect([frunkLine, trunkLine].map((line) => line.style.visibility)).toEqual([
    'visible',
    'visible',
  ]);
  // Straight down from where the label hangs to the part.
  expect(frunkLine.getAttribute('x1')).toBe('100');
  expect(frunkLine.getAttribute('y1')).toBe('150');
  expect(frunkLine.getAttribute('y2')).toBe('300');
  expect(frunk.dataset.side).toBe('right');
  // The trunk's text would run off the right edge, so it reads to the left of its line.
  expect(trunkLine.getAttribute('y1')).toBe('200');
  expect(trunk.dataset.side).toBe('left');

  // The lock's line stops short of the roof.
  const lockLine = document.querySelectorAll<SVGLineElement>('.compartmentLeaders line')[3];
  expect(lockLine.style.visibility).toBe('visible');
  expect(lockLine.getAttribute('y2')).toBe('190');
});

test('a label never rises into the status row, however the car is turned', () => {
  render(
    <CarStateProvider initialState={initialCarState}>
      <div className="topBarCarStatusIcons" />
      <CompartmentControls />
    </CarStateProvider>,
  );
  const row = document.querySelector<HTMLElement>('.topBarCarStatusIcons')!;
  vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 40));
  const root = document.querySelector<HTMLElement>('.carModelStatus')!;
  vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 60, 400, 100));

  act(() =>
    setCompartmentAnchors({
      frunk: { x: 100, y: 200 },
      trunk: null,
      chargePort: null,
      roof: { x: 250, y: 300 },
      // Tilted right over the top, the frunk's label would hang above the screen.
      frunkLabel: { x: 100, y: 10 },
      lockIcon: { x: 250, y: 5 },
      roofLine: { x: 250, y: 290 },
    }),
  );
  const [frunkLine] = leaderLines();
  // The row ends 40px down; the label's space starts 60px down.
  expect(frunkLine.getAttribute('y1')).toBe('-20');
});

function Signal() {
  const signal = useCar((state) => state.signal);
  return <output aria-label="signal">{signal}</output>;
}

test('the buttons beside the on-screen pedals work the turn signals', () => {
  render(
    <CarStateProvider initialState={initialCarState}>
      <Pedals />
      <Signal />
    </CarStateProvider>,
  );
  const left = screen.getByRole('button', { name: 'Left turn signal' });

  fireEvent.click(left);
  expect(screen.getByLabelText('signal')).toHaveTextContent('left');
  expect(left).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(screen.getByRole('button', { name: 'Right turn signal' }));
  expect(screen.getByLabelText('signal')).toHaveTextContent('right');

  fireEvent.click(screen.getByRole('button', { name: 'Right turn signal' }));
  expect(screen.getByLabelText('signal')).toHaveTextContent('off');
});

test('the charge port button follows the port and opens it', () => {
  function Port() {
    const open = useCar((state) => state.chargePortOpen);
    return <output aria-label="port">{open ? 'open' : 'shut'}</output>;
  }
  render(
    <CarStateProvider initialState={initialCarState}>
      <CompartmentControls />
      <Port />
    </CarStateProvider>,
  );
  // Hidden until the car reports the port, so it has no accessible name to find it by yet.
  const button = document.querySelector<HTMLButtonElement>('.chargePortBtn')!;
  expect(button.style.visibility).toBe('hidden');

  act(() =>
    setCompartmentAnchors({
      frunk: null,
      trunk: null,
      chargePort: { x: 200, y: 150, side: 1 },
      roof: null,
    }),
  );
  expect(button.style.visibility).toBe('visible');

  fireEvent.click(screen.getByRole('button', { name: 'Open charge port' }));
  expect(screen.getByLabelText('port')).toHaveTextContent('open');
  expect(screen.getByRole('button', { name: 'Close charge port' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  // Turned so the port faces away, the button goes.
  act(() => setCompartmentAnchors(NO_ANCHORS));
  expect(button.style.visibility).toBe('hidden');
});

test('Cybertruck shows Open/Close Tonneau and Open Tailgate without a Close Tailgate button', () => {
  const cybertruckState = {
    ...initialCarState,
    settings: { ...initialCarState.settings, carModel: 'cybertruck' as const },
  };
  function Readout() {
    const openCompartment = useCar((state) => state.openCompartment);
    const tonneauOpen = useCar((state) => state.tonneauOpen);
    return (
      <>
        <output aria-label="compartment">{openCompartment ?? 'closed'}</output>
        <output aria-label="tonneau">{tonneauOpen ? 'open' : 'closed'}</output>
      </>
    );
  }
  render(
    <CarStateProvider initialState={cybertruckState}>
      <CompartmentControls />
      <Readout />
    </CarStateProvider>,
  );

  // Cybertruck labels the rear button "Open Tailgate" and adds "Open Tonneau".
  expect(screen.queryByRole('button', { name: /Trunk/ })).not.toBeInTheDocument();
  const tonneau = screen.getByRole('button', { name: /Open\s*Tonneau/ });
  const tailgate = screen.getByRole('button', { name: /Open\s*Tailgate/ });

  // Opening and closing the tonneau keeps both Open and Close button states.
  fireEvent.click(tonneau);
  expect(screen.getByLabelText('tonneau')).toHaveTextContent('open');
  expect(screen.getByRole('button', { name: /Close\s*Tonneau/ })).toBeInTheDocument();

  // Opening the tailgate hides its on-screen button (closed manually on the 3D tailgate)
  // while leaving the tonneau button open and independent.
  fireEvent.click(tailgate);
  expect(screen.getByLabelText('compartment')).toHaveTextContent('trunk');
  expect(screen.getByLabelText('tonneau')).toHaveTextContent('open');
  expect(screen.queryByRole('button', { name: /Tailgate/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Close\s*Tonneau/ })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: /Close\s*Tonneau/ }));
  expect(screen.getByLabelText('tonneau')).toHaveTextContent('closed');
  expect(screen.getByRole('button', { name: /Open\s*Tonneau/ })).toBeInTheDocument();
});

test('Cybertruck places the tonneau leader above the roof and staggers the tailgate below it', () => {
  const cybertruckState = {
    ...initialCarState,
    settings: { ...initialCarState.settings, carModel: 'cybertruck' as const },
  };
  render(
    <CarStateProvider initialState={cybertruckState}>
      <CompartmentControls />
    </CarStateProvider>,
  );
  const root = document.querySelector<HTMLElement>('.carModelStatus')!;
  vi.spyOn(root, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 400, 100));

  act(() =>
    setCompartmentAnchors({
      frunk: { x: 80, y: 290 },
      trunk: { x: 360, y: 270 },
      tonneau: { x: 290, y: 245 },
      chargePort: null,
      roof: { x: 200, y: 200 },
      frunkLabel: { x: 80, y: 150 },
      trunkLabel: { x: 360, y: 225 },
      tonneauLabel: { x: 290, y: 145 },
      lockIcon: { x: 200, y: 120 },
      roofLine: { x: 200, y: 190 },
    }),
  );

  const lines = [...document.querySelectorAll<SVGLineElement>('.compartmentLeaders line')];
  const trunkLine = lines[1];
  const tonneauLine = lines[4];
  expect(tonneauLine.style.visibility).toBe('visible');
  expect(trunkLine.style.visibility).toBe('visible');
  // Tailgate label sits lower than the tonneau label (higher y1) so they never collide.
  expect(Number(trunkLine.getAttribute('y1'))).toBeGreaterThan(
    Number(tonneauLine.getAttribute('y1')),
  );
});
