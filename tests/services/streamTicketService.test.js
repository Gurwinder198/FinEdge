import {
  issueTicket,
  redeemTicket,
  ticketCache,
  TICKET_TTL_MS,
} from '../../src/services/streamTicketService.js';

describe('streamTicketService', () => {
  afterEach(() => {
    ticketCache.clear();
  });

  it('has a 30 second TTL', () => {
    expect(TICKET_TTL_MS).toBe(30_000);
  });

  it('issues a random ticket string with expiresIn in seconds', () => {
    const result = issueTicket('user-1');

    expect(typeof result.ticket).toBe('string');
    expect(result.ticket.length).toBeGreaterThan(20);
    expect(result.expiresIn).toBe(30);
  });

  it('issues a different ticket on each call, even for the same user', () => {
    const a = issueTicket('user-1');
    const b = issueTicket('user-1');

    expect(a.ticket).not.toBe(b.ticket);
  });

  it('redeemTicket returns the user id for a freshly issued ticket', () => {
    const { ticket } = issueTicket('user-42');

    expect(redeemTicket(ticket)).toBe('user-42');
  });

  it('redeemTicket is single-use: redeeming it again returns null', () => {
    const { ticket } = issueTicket('user-42');

    expect(redeemTicket(ticket)).toBe('user-42');
    expect(redeemTicket(ticket)).toBeNull();
  });

  it('redeemTicket returns null for an unknown ticket, never throws', () => {
    expect(() => redeemTicket('never-issued')).not.toThrow();
    expect(redeemTicket('never-issued')).toBeNull();
  });

  it('redeemTicket returns null once the ticket has expired', async () => {
    ticketCache.set('short-lived-ticket', 'user-7', 20);

    await new Promise((resolve) => setTimeout(resolve, 40));

    expect(redeemTicket('short-lived-ticket')).toBeNull();
  });
});
