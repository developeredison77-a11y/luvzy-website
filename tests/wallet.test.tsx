import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError, customerApi, type WalletOrder, type WalletTransaction } from '../src/services/customerApi';
import type { RazorpayInstance, RazorpayOptions } from '../src/services/razorpay';
import { coinPackages, renderApp, resetAppState, signInWithStubs, wallet } from './helpers';

const order = (overrides: Partial<WalletOrder> = {}): WalletOrder => ({
  id: 12, status: 'created', package_name: 'Starter', coins: 110, amount_minor: 2000, price: '20.00', currency: 'INR',
  created_at: '2026-11-19T10:00:00+00:00', paid_at: null, failure_reason: null, ...overrides,
});

const checkout = {
  key: 'rzp_test_abc', order_id: 'order_ABC', amount: 2000, currency: 'INR', name: 'Luvzy', description: 'Starter · 110 coins',
  prefill: { name: 'Asha', contact: '+919999999999' }, notes: { purchase_id: '12' },
};

const transaction = (id: number, overrides: Partial<WalletTransaction> = {}): WalletTransaction => ({
  id: String(id), direction: 'credit', coins: 110, balance_after: 610, type: 'purchase', description: `Coin purchase · Starter ${id}`, created_at: '2026-11-19T10:00:00+00:00', ...overrides,
});

type CheckoutHarness = { options: RazorpayOptions; open: ReturnType<typeof vi.fn>; failed: ((event: { error: { code?: string; description?: string; metadata?: { payment_id?: string } } }) => void) | null };

function installRazorpay() {
  const sessions: CheckoutHarness[] = [];
  window.Razorpay = vi.fn(function RazorpayMock(this: RazorpayInstance, options: RazorpayOptions) {
    const session: CheckoutHarness = { options, open: vi.fn(), failed: null };
    sessions.push(session);
    this.open = session.open;
    this.close = vi.fn();
    this.on = (_event, handler) => { session.failed = handler as CheckoutHarness['failed']; };
  }) as unknown as typeof window.Razorpay;
  return sessions;
}

describe('wallet and Razorpay coin purchase', () => {
  beforeEach(() => {
    resetAppState();
    vi.spyOn(customerApi, 'walletPackages').mockResolvedValue({ data: coinPackages });
    vi.spyOn(customerApi, 'walletTransactions').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });    vi.spyOn(customerApi, 'walletOrders').mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, per_page: 20, total: 0 } });
  });
  afterEach(() => { cleanup(); vi.restoreAllMocks(); delete window.Razorpay; });

  it('renders server packages as compact tiles with bonus, badge, picture tier and balance', async () => {
    signInWithStubs({ balance: 610 });
    renderApp('/wallet');

    const starter = await screen.findByRole('button', { name: 'Buy 110 coins for ₹20.00' });
    const popular = screen.getByRole('button', { name: 'Buy 300 coins for ₹50.00' });
    expect(starter).toHaveTextContent('₹20.00');
    expect(starter.closest('article')).toHaveTextContent('110');
    expect(starter.closest('article')).toHaveTextContent('10% More');
    expect(starter.closest('article')).toHaveTextContent('Starter');
    expect(popular.closest('article')).toHaveTextContent('Most popular');
    expect(popular.closest('article')).not.toHaveTextContent('More');
    expect(starter.closest('article')?.querySelector('img')).toHaveAttribute('src', '/images/coin-packs/tier-1.png');
    expect(popular.closest('article')?.querySelector('img')).toHaveAttribute('src', '/images/coin-packs/tier-6.png');
    expect(starter.closest('article')?.querySelector('img')).toHaveAttribute('aria-hidden', 'true');
    await waitFor(() => expect(document.querySelector('.wallet-balance strong')).toHaveTextContent('610'));
    expect(screen.getAllByRole('button', { name: /^Buy \d/ })).toHaveLength(2);
    expect(screen.queryByText(/demo only|sample coins|fictional/i)).not.toBeInTheDocument();
  });

  it('shows the admin-uploaded pack image, and the tier art when image_url is null or invalid', async () => {
    vi.spyOn(customerApi, 'walletPackages').mockResolvedValue({ data: [
      { ...coinPackages[0], image_url: 'http://localhost:8030/storage/coin-packs/a.png' },
      { ...coinPackages[1], image_url: null },
      { ...coinPackages[1], id: 3, code: 'BAD', price: '70.00', price_minor: 7000, label: null, image_url: 'javascript:alert(1)' },
    ] });
    signInWithStubs({ balance: 610 });
    renderApp('/wallet');
    const first = await screen.findByRole('button', { name: 'Buy 110 coins for ₹20.00' });
    const imgs = document.querySelectorAll('img.nc-coin-tile-art');
    expect(first.closest('article')?.querySelector('img')).toHaveAttribute('src', 'http://localhost:8030/storage/coin-packs/a.png');
    expect(imgs[1]).toHaveAttribute('src', expect.stringMatching(/^\/images\/coin-packs\/tier-\d\.png$/));
    expect(imgs[2]).toHaveAttribute('src', expect.stringMatching(/^\/images\/coin-packs\/tier-\d\.png$/));
  });

  it('falls back to the tier art once when the uploaded image fails to load', async () => {
    vi.spyOn(customerApi, 'walletPackages').mockResolvedValue({ data: [{ ...coinPackages[0], image_url: 'https://cdn.example.com/missing.png' }] });
    signInWithStubs({ balance: 610 });
    renderApp('/wallet');
    const buy = await screen.findByRole('button', { name: 'Buy 110 coins for ₹20.00' });
    const img = buy.closest('article')!.querySelector('img')!;
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/missing.png');
    act(() => { img.dispatchEvent(new Event('error')); });
    await waitFor(() => expect(img).toHaveAttribute('src', '/images/coin-packs/tier-1.png'));
    act(() => { img.dispatchEvent(new Event('error')); });
    expect(img).toHaveAttribute('src', '/images/coin-packs/tier-1.png');
  });

  it('confirms and completes a clearly labelled demo purchase without opening Razorpay', async () => {
    signInWithStubs({ balance: 500, paymentsDummyEnabled: true });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const sessions = installRazorpay();
    const demoPurchase = vi.spyOn(customerApi, 'createDemoWalletPurchase').mockResolvedValue({ data: { order: order({ status: 'paid' }), wallet: { balance: 610 } } });
    const user = userEvent.setup();
    renderApp('/coin-packages');

    expect(await screen.findByRole('heading', { name: 'Coin Packages' })).toBeInTheDocument();
    expect(screen.getByText('DEMO CHECKOUT')).toBeInTheDocument();
    await user.click((await screen.findAllByRole('button', { name: /^Buy \d/ }))[0]);

    await waitFor(() => expect(demoPurchase).toHaveBeenCalledWith(1, expect.stringMatching(/^[0-9a-f-]{36}$/)));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('no payment will be charged'));
    expect(sessions).toHaveLength(0);
    expect(await screen.findByText('Coins added')).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('.wallet-balance strong')).toHaveTextContent('610'));
  });

  it('reloads the packs after a credited purchase so a first-purchase-only Welcome plan disappears', async () => {
    signInWithStubs({ balance: 500, paymentsDummyEnabled: true });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const packs = vi.spyOn(customerApi, 'walletPackages')
      .mockResolvedValueOnce({ data: coinPackages })
      .mockResolvedValue({ data: coinPackages.slice(1) });
    vi.spyOn(customerApi, 'createDemoWalletPurchase').mockResolvedValue({ data: { order: order({ status: 'paid' }), wallet: { balance: 610 } } });
    const user = userEvent.setup();
    renderApp('/coin-packages');

    await user.click(await screen.findByRole('button', { name: 'Buy 110 coins for ₹20.00' }));

    expect(await screen.findByText('Coins added')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Buy 110 coins for ₹20.00' })).not.toBeInTheDocument());
    expect(packs.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('button', { name: 'Buy 300 coins for ₹50.00' })).toBeInTheDocument();
  });

  it('does not create a demo purchase when the customer cancels confirmation', async () => {
    signInWithStubs({ paymentsDummyEnabled: true });
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const demoPurchase = vi.spyOn(customerApi, 'createDemoWalletPurchase');
    const user = userEvent.setup();
    renderApp('/wallet');

    await user.click((await screen.findAllByRole('button', { name: /^Buy \d/ }))[0]);
    expect(demoPurchase).not.toHaveBeenCalled();
    expect(document.querySelector('.wallet-balance strong')).toHaveTextContent('500');
  });

  it('creates an order, opens Checkout with the server payload, verifies the payment and refreshes the balance', async () => {
    signInWithStubs({ balance: 610 });
    const sessions = installRazorpay();
    const createOrder = vi.spyOn(customerApi, 'createWalletOrder').mockResolvedValue({ data: { order: order(), checkout } });
    const verify = vi.spyOn(customerApi, 'verifyWalletOrder').mockResolvedValue({ data: { order: order({ status: 'paid' }), wallet: { balance: 720 } } });
    const user = userEvent.setup();
    renderApp('/wallet');

    await user.click((await screen.findAllByRole('button', { name: /^Buy \d/ }))[0]);
    await waitFor(() => expect(sessions).toHaveLength(1));
    expect(createOrder).toHaveBeenCalledWith(1, expect.stringMatching(/^[0-9a-f-]{36}$/));
    expect(sessions[0].options).toMatchObject({ key: 'rzp_test_abc', order_id: 'order_ABC', amount: 2000, currency: 'INR', prefill: { contact: '+919999999999' } });
    expect(sessions[0].options).toMatchObject({ theme: { color: '#7C3AED', backdrop_color: 'rgba(9, 9, 22, 0.78)' }, modal: { confirm_close: true } });
    expect(sessions[0].open).toHaveBeenCalledOnce();

    const transactions = vi.mocked(customerApi.walletTransactions);
    transactions.mockResolvedValue({ data: [transaction(55)], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 } });
    sessions[0].options.handler({ razorpay_order_id: 'order_ABC', razorpay_payment_id: 'pay_1', razorpay_signature: 'sig' });

    await waitFor(() => expect(verify).toHaveBeenCalledWith(12, { razorpay_order_id: 'order_ABC', razorpay_payment_id: 'pay_1', razorpay_signature: 'sig' }));
    expect(await screen.findByText('Coins added')).toBeInTheDocument();
    expect(screen.getByText('110 coins were added to your wallet.')).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('.wallet-balance strong')).toHaveTextContent('720'));
    expect(document.querySelector('.nc-header-wallet')).toHaveTextContent('720');
    expect(await screen.findByText('Coin purchase · Starter 55')).toBeInTheDocument();
  });

  it('reports a dismissed Checkout as cancelled, shows a warning and allows another attempt', async () => {
    signInWithStubs();
    const sessions = installRazorpay();
    const createOrder = vi.spyOn(customerApi, 'createWalletOrder').mockResolvedValue({ data: { order: order(), checkout } });
    const failure = vi.spyOn(customerApi, 'failWalletOrder').mockResolvedValue({});
    const verify = vi.spyOn(customerApi, 'verifyWalletOrder');
    const user = userEvent.setup();
    renderApp('/wallet');

    const buy = (await screen.findAllByRole('button', { name: /^Buy \d/ }))[0];
    await user.click(buy);
    await waitFor(() => expect(sessions).toHaveLength(1));
    expect(screen.getAllByRole('button', { name: /opening checkout/i })).toHaveLength(1);
    sessions[0].options.modal?.ondismiss?.();

    expect(await screen.findByText('Payment cancelled')).toBeInTheDocument();
    expect(failure).toHaveBeenCalledWith(12, { reason: 'cancelled' });
    expect(verify).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Buy \d/ })).toHaveLength(2));
    await user.click(screen.getAllByRole('button', { name: /^Buy \d/ })[0]);
    await waitFor(() => expect(sessions).toHaveLength(2));
    expect(createOrder).toHaveBeenCalledTimes(2);
    expect(createOrder.mock.calls[0][1]).not.toBe(createOrder.mock.calls[1][1]);
  });

  it('reports a payment.failed event with the gateway reason and does not double-report on dismiss', async () => {
    signInWithStubs();
    const sessions = installRazorpay();
    vi.spyOn(customerApi, 'createWalletOrder').mockResolvedValue({ data: { order: order(), checkout } });
    const failure = vi.spyOn(customerApi, 'failWalletOrder').mockResolvedValue({});
    const user = userEvent.setup();
    renderApp('/wallet');

    await user.click((await screen.findAllByRole('button', { name: /^Buy \d/ }))[0]);
    await waitFor(() => expect(sessions).toHaveLength(1));
    sessions[0].failed?.({ error: { code: 'BAD_REQUEST_ERROR', description: 'Card declined by the bank', metadata: { payment_id: 'pay_9' } } });
    expect(await screen.findByText('Payment failed')).toBeInTheDocument();
    expect(screen.getByText('Card declined by the bank')).toBeInTheDocument();
    expect(failure).toHaveBeenCalledWith(12, { reason: 'failed', code: 'BAD_REQUEST_ERROR', description: 'Card declined by the bank', razorpay_payment_id: 'pay_9' });
    sessions[0].options.modal?.ondismiss?.();
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Buy \d/ })).toHaveLength(2));
    expect(failure).toHaveBeenCalledOnce();
  });

  it('shows the server message and keeps the balance when verification returns 422', async () => {
    signInWithStubs({ balance: 610 });
    const sessions = installRazorpay();
    vi.spyOn(customerApi, 'createWalletOrder').mockResolvedValue({ data: { order: order(), checkout } });
    vi.spyOn(customerApi, 'verifyWalletOrder').mockRejectedValue(new ApiRequestError('The payment signature is invalid.', {}, 422));
    const user = userEvent.setup();
    renderApp('/wallet');

    await user.click((await screen.findAllByRole('button', { name: /^Buy \d/ }))[0]);
    await waitFor(() => expect(sessions).toHaveLength(1));
    sessions[0].options.handler({ razorpay_order_id: 'order_ABC', razorpay_payment_id: 'pay_1', razorpay_signature: 'bad' });

    expect(await screen.findByText('Payment not verified')).toBeInTheDocument();
    expect(screen.getAllByText('The payment signature is invalid.').length).toBeGreaterThan(0);
    expect(document.querySelector('.wallet-balance strong')).toHaveTextContent('610');
    expect(screen.queryByText('Coins added')).not.toBeInTheDocument();
  });

  it('polls the order after a 202 processing response and credits the coins when it is paid', async () => {
    signInWithStubs({ balance: 610 });
    const sessions = installRazorpay();
    vi.spyOn(customerApi, 'createWalletOrder').mockResolvedValue({ data: { order: order(), checkout } });
    vi.spyOn(customerApi, 'verifyWalletOrder').mockResolvedValue({ data: { order: order({ status: 'processing' }) } });
    const poll = vi.spyOn(customerApi, 'walletOrder')
      .mockResolvedValueOnce({ data: { order: order({ status: 'processing' }) } })
      .mockResolvedValueOnce({ data: { order: order({ status: 'paid' }) } });
    const user = userEvent.setup();
    renderApp('/wallet');

    await user.click((await screen.findAllByRole('button', { name: /^Buy \d/ }))[0]);
    await waitFor(() => expect(sessions).toHaveLength(1));
    vi.mocked(customerApi.wallet).mockResolvedValue(wallet(720));
    sessions[0].options.handler({ razorpay_order_id: 'order_ABC', razorpay_payment_id: 'pay_1', razorpay_signature: 'sig' });

    expect(await screen.findByText('Coins added', {}, { timeout: 6000 })).toBeInTheDocument();
    expect(poll).toHaveBeenCalledTimes(2);
    expect(poll).toHaveBeenCalledWith(12);
    await waitFor(() => expect(document.querySelector('.wallet-balance strong')).toHaveTextContent('720'));
  }, 12_000);

  it('polls the order instead of reporting "Payment not verified" when verification fails with a network error, riding out a failed poll', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      signInWithStubs({ balance: 610 });
      const sessions = installRazorpay();
      vi.spyOn(customerApi, 'createWalletOrder').mockResolvedValue({ data: { order: order(), checkout } });
      const verify = vi.spyOn(customerApi, 'verifyWalletOrder').mockRejectedValue(new TypeError('Failed to fetch'));
      const poll = vi.spyOn(customerApi, 'walletOrder')
        .mockRejectedValueOnce(new ApiRequestError('Bad gateway.', {}, 502))
        .mockResolvedValueOnce({ data: { order: order({ status: 'processing' }) } })
        .mockResolvedValueOnce({ data: { order: order({ status: 'paid' }) } });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderApp('/wallet');

      await user.click((await screen.findAllByRole('button', { name: /^Buy \d/ }))[0]);
      await waitFor(() => expect(sessions).toHaveLength(1));
      vi.mocked(customerApi.wallet).mockResolvedValue(wallet(720));
      sessions[0].options.handler({ razorpay_order_id: 'order_ABC', razorpay_payment_id: 'pay_1', razorpay_signature: 'sig' });
      await waitFor(() => expect(verify).toHaveBeenCalled());
      await act(async () => { await vi.advanceTimersByTimeAsync(5_900); });

      expect(await screen.findByText('Coins added')).toBeInTheDocument();
      expect(poll).toHaveBeenCalledTimes(3);
      expect(poll).toHaveBeenCalledWith(12);
      expect(screen.queryByText('Payment not verified')).not.toBeInTheDocument();
      await waitFor(() => expect(document.querySelector('.wallet-balance strong')).toHaveTextContent('720'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops polling after a bounded number of transient errors, says the payment is still being confirmed and refreshes the balance', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      signInWithStubs({ balance: 610 });
      const sessions = installRazorpay();
      vi.spyOn(customerApi, 'createWalletOrder').mockResolvedValue({ data: { order: order(), checkout } });
      vi.spyOn(customerApi, 'verifyWalletOrder').mockRejectedValue(new ApiRequestError('Server error.', {}, 500));
      const poll = vi.spyOn(customerApi, 'walletOrder').mockRejectedValue(new TypeError('Failed to fetch'));
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderApp('/wallet');

      await user.click((await screen.findAllByRole('button', { name: /^Buy \d/ }))[0]);
      await waitFor(() => expect(sessions).toHaveLength(1));
      const walletCalls = vi.mocked(customerApi.wallet).mock.calls.length;
      vi.mocked(customerApi.wallet).mockResolvedValue(wallet(720));
      sessions[0].options.handler({ razorpay_order_id: 'order_ABC', razorpay_payment_id: 'pay_1', razorpay_signature: 'sig' });
      await act(async () => { await vi.advanceTimersByTimeAsync(18_400); });

      expect(await screen.findByText('Payment processing')).toBeInTheDocument();
      expect(screen.queryByText('Payment not verified')).not.toBeInTheDocument();
      expect(poll).toHaveBeenCalledTimes(4);
      await waitFor(() => expect(vi.mocked(customerApi.wallet).mock.calls.length).toBeGreaterThan(walletCalls));
      await waitFor(() => expect(document.querySelector('.wallet-balance strong')).toHaveTextContent('720'));
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the existing cards but never opens Checkout when payments are not configured', async () => {
    signInWithStubs({ paymentsEnabled: false });
    const sessions = installRazorpay();
    const createOrder = vi.spyOn(customerApi, 'createWalletOrder');
    const user = userEvent.setup();
    renderApp('/wallet');

    expect(await screen.findByText('Payments are not configured yet.')).toBeInTheDocument();
    expect(screen.getByText('UNAVAILABLE')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /^Buy \d/ })[0]);
    expect(await screen.findByText('Payments unavailable')).toBeInTheDocument();
    expect(createOrder).not.toHaveBeenCalled();
    expect(sessions).toHaveLength(0);
  });

  it('shows a server error when the order cannot be created and leaves the packs retryable', async () => {
    signInWithStubs();
    installRazorpay();
    vi.spyOn(customerApi, 'createWalletOrder').mockRejectedValue(new ApiRequestError('The payment gateway is unavailable.', {}, 502));
    const user = userEvent.setup();
    renderApp('/wallet');

    await user.click((await screen.findAllByRole('button', { name: /^Buy \d/ }))[0]);
    expect(await screen.findByText('Could not start payment')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Buy \d/ })[0]).toBeEnabled());
  });

  it('lists transactions and loads further pages on request', async () => {
    signInWithStubs();
    const list = vi.mocked(customerApi.walletTransactions);
    list.mockResolvedValueOnce({ data: [transaction(2), transaction(1, { direction: 'debit', coins: 40, type: 'call', description: 'Video call · 2 min' })], meta: { current_page: 1, last_page: 2, per_page: 2, total: 3 } });
    list.mockResolvedValueOnce({ data: [transaction(0, { description: 'Coin purchase · Older' })], meta: { current_page: 2, last_page: 2, per_page: 2, total: 3 } });
    const user = userEvent.setup();
    renderApp('/wallet');

    expect(await screen.findByText('Coin purchase · Starter 2')).toBeInTheDocument();
    expect(screen.getByText('+110 coins')).toBeInTheDocument();
    expect(screen.getByText('−40 coins')).toBeInTheDocument();
    // "View all" opens the full history and fetches the next page.
    await user.click(screen.getByRole('button', { name: 'View all' }));
    expect(await screen.findByText('Coin purchase · Older')).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith(2, 20, undefined);
    expect(screen.queryByRole('button', { name: 'Load more' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'View all' })).not.toBeInTheDocument();
  });

  it('shows whole-wallet totals in Wallet Insights', async () => {
    signInWithStubs({ balance: 550 });
    vi.mocked(customerApi.walletTransactions).mockResolvedValue({ data: [transaction(1, { coins: 550, balance_after: 550 })], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 }, summary: { total_added: 550, total_spent: 0, transactions: 1 } });
    renderApp('/wallet');

    const insights = await screen.findByRole('region', { name: 'Wallet insights' });
    await waitFor(() => expect(insights).toHaveTextContent('+550Total added'));
    expect(insights).toHaveTextContent('550Current balance');
    expect(insights).toHaveTextContent('1Total transactions');
    expect(await screen.findByText('+550 coins')).toHaveClass('is-credit');
  });

  it('shows a dash, not +0, for Total added when the server sends no summary, and keeps the list total', async () => {
    signInWithStubs({ balance: 550 });
    vi.mocked(customerApi.walletTransactions).mockResolvedValue({ data: [transaction(1, { coins: 550, balance_after: 550 })], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1234 } });
    renderApp('/wallet');

    const insights = await screen.findByRole('region', { name: 'Wallet insights' });
    await waitFor(() => expect(insights).toHaveTextContent('1,234Total transactions'));
    expect(insights).toHaveTextContent('—Total added');
    expect(insights).not.toHaveTextContent('+0Total added');
  });

  it('shows pack prices with two decimals', async () => {
    signInWithStubs({ balance: 610 });
    vi.spyOn(customerApi, 'walletPackages').mockResolvedValue({ data: [{ ...coinPackages[0], price: '1250.5', price_minor: 125050 }] });
    renderApp('/wallet');

    expect(await screen.findByRole('button', { name: /for ₹1,250\.50$/ })).toBeInTheDocument();
  });

  it('resumes confirming a recent processing payment after a refresh and credits it once the server confirms', async () => {
    signInWithStubs({ balance: 610 });
    vi.mocked(customerApi.walletOrders).mockResolvedValue({ data: [order({ id: 21, status: 'processing', created_at: new Date().toISOString() })], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 } });
    const poll = vi.spyOn(customerApi, 'walletOrder').mockResolvedValue({ data: { order: order({ id: 21, status: 'paid' }) } });
    renderApp('/wallet');

    expect(await screen.findByText(/confirming your last payment/i)).toBeInTheDocument();
    expect(await screen.findByText('Coins added', {}, { timeout: 6000 })).toBeInTheDocument();
    expect(poll).toHaveBeenCalledWith(21);
  }, 12_000);

  it('stops confirming and explains when a resumed order has expired', async () => {
    signInWithStubs();
    vi.mocked(customerApi.walletOrders).mockResolvedValue({ data: [order({ id: 24, status: 'processing', created_at: new Date().toISOString() })], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 } });
    const poll = vi.spyOn(customerApi, 'walletOrder').mockResolvedValue({ data: { order: order({ id: 24, status: 'expired' }) } });
    renderApp('/wallet');

    expect(await screen.findByText('Payment not completed', {}, { timeout: 6000 })).toBeInTheDocument();
    expect(poll).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Coins added')).not.toBeInTheDocument();
  }, 12_000);

  it('does not poll old or never-paid orders on load', async () => {
    signInWithStubs();
    vi.mocked(customerApi.walletOrders).mockResolvedValue({ data: [order({ id: 22, status: 'processing', created_at: '2026-01-01T00:00:00+00:00' }), order({ id: 23, status: 'created', created_at: new Date().toISOString() })], meta: { current_page: 1, last_page: 1, per_page: 20, total: 2 } });
    const poll = vi.spyOn(customerApi, 'walletOrder');
    renderApp('/wallet');

    await screen.findByRole('heading', { name: /Payment history/ });
    await new Promise((resolve) => setTimeout(resolve, 2000));
    expect(poll).not.toHaveBeenCalled();
  }, 8_000);

  it('lists payment history with friendly status labels and loads further pages', async () => {
    signInWithStubs();
    const list = vi.mocked(customerApi.walletOrders);
    list.mockResolvedValueOnce({
      data: [
        order({ id: 7, status: 'paid', package_name: 'Starter', paid_at: '2026-11-19T10:05:00+00:00' }),
        order({ id: 6, status: 'failed', package_name: 'Value', coins: 300, amount_minor: 5000, failure_reason: 'Card declined by the bank' }),
        order({ id: 5, status: 'processing', package_name: 'Processing pack' }),
        order({ id: 4, status: 'expired', package_name: 'Expired pack' }),
        order({ id: 3, status: 'refunded', package_name: 'Refunded pack' }),
        order({ id: 2, status: 'created', package_name: 'Created pack' }),
      ],
      meta: { current_page: 1, last_page: 2, per_page: 6, total: 7 },
    });
    list.mockResolvedValueOnce({ data: [order({ id: 1, status: 'partially_refunded', package_name: 'Older pack' })], meta: { current_page: 2, last_page: 2, per_page: 6, total: 7 } });
    const user = userEvent.setup();
    renderApp('/wallet');

    const section = (await screen.findByRole('heading', { name: /Payment history/ })).closest('section') as HTMLElement;
    expect(await within(section).findByText('Starter')).toBeInTheDocument();
    expect(section).toHaveTextContent('110 coins');
    expect(section).toHaveTextContent('₹20.00');
    expect(within(section).getByText('Paid')).toHaveClass('is-credit');
    expect(within(section).getByText('Failed')).toHaveClass('is-debit');
    expect(within(section).getByText('Card declined by the bank')).toBeInTheDocument();
    expect(within(section).getByText('Processing')).toBeInTheDocument();
    expect(within(section).getByText('Expired')).toBeInTheDocument();
    expect(within(section).queryByText('Awaiting payment')).not.toBeInTheDocument();
    expect(within(section).getByText('Refunded')).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'View all' }));
    expect(await within(section).findByText('Older pack')).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith(2, 20, undefined);
    expect(within(section).getByText('Awaiting payment')).toBeInTheDocument();
    expect(within(section).getByText('Partially refunded')).toBeInTheDocument();
  });

  it('shows an empty payment history state', async () => {
    signInWithStubs();
    renderApp('/wallet');
    expect(await screen.findByText('No payments yet')).toBeInTheDocument();
  });

  it('reloads payment history after a purchase is credited', async () => {
    signInWithStubs({ balance: 610 });
    const sessions = installRazorpay();
    vi.spyOn(customerApi, 'createWalletOrder').mockResolvedValue({ data: { order: order(), checkout } });
    vi.spyOn(customerApi, 'verifyWalletOrder').mockResolvedValue({ data: { order: order({ status: 'paid' }), wallet: { balance: 720 } } });
    const list = vi.mocked(customerApi.walletOrders);
    const user = userEvent.setup();
    renderApp('/wallet');

    await user.click((await screen.findAllByRole('button', { name: /^Buy \d/ }))[0]);
    await waitFor(() => expect(sessions).toHaveLength(1));
    const before = list.mock.calls.length;
    list.mockResolvedValue({ data: [order({ id: 12, status: 'paid', package_name: 'Fresh pack' })], meta: { current_page: 1, last_page: 1, per_page: 20, total: 1 } });
    sessions[0].options.handler({ razorpay_order_id: 'order_ABC', razorpay_payment_id: 'pay_1', razorpay_signature: 'sig' });

    expect(await screen.findByText('Fresh pack')).toBeInTheDocument();
    expect(list.mock.calls.length).toBeGreaterThan(before);
  });

  it('explains neutrally when coin purchases are not available on this platform', async () => {
    signInWithStubs();
    vi.mocked(customerApi.wallet).mockResolvedValue({ data: { balance: 500, unit: 'COIN', payments: { enabled: false, provider: null, mode: null, dummy_enabled: false, platform: 'website', unavailable_reason: 'platform_disabled' } } });
    const createOrder = vi.spyOn(customerApi, 'createWalletOrder');
    const user = userEvent.setup();
    renderApp('/wallet');

    expect(await screen.findByText('Coin purchases are not available here yet.')).toBeInTheDocument();
    expect(screen.queryByText('Payments are not configured yet.')).not.toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /^Buy \d/ })[0]);
    expect(createOrder).not.toHaveBeenCalled();
  });

  it('shows the server message on a 403 when the order cannot be created and keeps packs retryable', async () => {
    signInWithStubs();
    installRazorpay();
    vi.spyOn(customerApi, 'createWalletOrder').mockRejectedValue(new ApiRequestError('Coin purchases are not available on this platform.', {}, 403, { reason: 'platform_disabled' }));
    const user = userEvent.setup();
    renderApp('/wallet');

    await user.click((await screen.findAllByRole('button', { name: /^Buy \d/ }))[0]);
    expect(await screen.findByText('Could not start payment')).toBeInTheDocument();
    expect(screen.getAllByText('Coin purchases are not available on this platform.').length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getAllByRole('button', { name: /^Buy \d/ })[0]).toBeEnabled());
  });
});
