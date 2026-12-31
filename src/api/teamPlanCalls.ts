/**
 * Phase 2, wave 6 calls (team, plan, referrals, shop profile), part of {@link ShopClient}. Kept in
 * their own file so the client's other waves merge cleanly; `shopClient.ts` spreads them in.
 *
 * Team paths carry the shop id twice (path and `X-Shop-Id`): the server checks the RBAC team flag
 * against the header and membership against the path, so both come from the same `shopId()`.
 *
 * Pure apart from the injected calls: no Expo or React Native import.
 */
import type {
  AcceptInvitationResponse,
  AddOnOption,
  Invitation,
  JoinRequest,
  JoinRequestAction,
  PlanCard,
  ProcessJoinRequestResponse,
  ReferralRewards,
  ReferralSummary,
  SendInvitationRequest,
  SendInvitationResponse,
  ShopDetail,
  ShopEntitlements,
  ShopMember,
  ShopPlanStatus,
  UpdateShopRequest,
  Wallet,
} from './contracts';
import { isNotAuthenticated, ServerRefusal, type HttpMethod } from './transport';

export interface TeamPlanCalls {
  /** `GET /shops/{shop}/users`: membership roles (and a worker's employee code). */
  shopMembers(): Promise<ShopMember[]>;
  /** `GET /shops/{shop}/invitations`: only the ones the caller sent. */
  shopInvitations(): Promise<Invitation[]>;
  /**
   * `POST /shops/{shop}/invitations`. The server answers 401 to a member who is not the owner;
   * that 401 is thrown as a refusal and does not sign out.
   */
  sendInvitation(request: SendInvitationRequest): Promise<SendInvitationResponse>;
  /** `GET /shops/join-requests?shopId=`: owner only, every status. */
  joinRequests(): Promise<JoinRequest[]>;
  processJoinRequest(
    requestId: string,
    action: JoinRequestAction,
  ): Promise<ProcessJoinRequestResponse>;
  /** `GET /users/invitations`: invitations sent to me. */
  myInvitations(): Promise<Invitation[]>;
  acceptInvitation(invitationId: string): Promise<AcceptInvitationResponse>;
  planStatus(): Promise<ShopPlanStatus>;
  plans(): Promise<PlanCard[]>;
  entitlements(): Promise<ShopEntitlements>;
  addOnOptions(): Promise<AddOnOption[]>;
  referralSummary(): Promise<ReferralSummary>;
  referralRewards(): Promise<ReferralRewards>;
  wallet(): Promise<Wallet>;
  activeShop(): Promise<ShopDetail>;
  updateActiveShop(request: UpdateShopRequest): Promise<ShopDetail>;
}

export interface TeamPlanDeps {
  /** A signed-in call (a 401 ends the session). */
  call<T>(method: HttpMethod, path: string, body?: unknown): Promise<T>;
  /** The same call without ending the session on 401. */
  callKeepSession<T>(method: HttpMethod, path: string, body?: unknown): Promise<T>;
  shopId(): string | null;
}

/** A list the server wraps twice (`data.data[]`). */
type Wrapped<T> = { data?: T[] | null } | null;

export function createTeamPlanCalls(deps: TeamPlanDeps): TeamPlanCalls {
  const { call } = deps;
  const enc = encodeURIComponent;
  const shop = () => enc(deps.shopId() ?? '');

  return {
    async shopMembers() {
      return (await call<Wrapped<ShopMember>>('GET', `/shops/${shop()}/users`))?.data ?? [];
    },
    async shopInvitations() {
      return (await call<Wrapped<Invitation>>('GET', `/shops/${shop()}/invitations`))?.data ?? [];
    },
    async sendInvitation(request) {
      try {
        return await deps.callKeepSession<SendInvitationResponse>(
          'POST',
          `/shops/${shop()}/invitations`,
          { inviteeEmail: request.inviteeEmail.trim(), role: request.role },
        );
      } catch (error) {
        // "User does not have owner access to this shop" is a 401 here, not an ended session.
        if (isNotAuthenticated(error)) throw new ServerRefusal(401, error.message);
        throw error;
      }
    },
    async joinRequests() {
      return (
        (await call<Wrapped<JoinRequest>>('GET', `/shops/join-requests?shopId=${shop()}`))?.data ??
        []
      );
    },
    processJoinRequest: (requestId, action) =>
      call<ProcessJoinRequestResponse>('POST', `/shops/join-requests/${enc(requestId)}/process`, {
        action,
      }),
    async myInvitations() {
      return (await call<Wrapped<Invitation>>('GET', '/users/invitations'))?.data ?? [];
    },
    acceptInvitation: (invitationId) =>
      call<AcceptInvitationResponse>('POST', `/invitations/${enc(invitationId)}/accept`, {}),
    planStatus: () => call<ShopPlanStatus>('GET', '/plans/shop/status'),
    async plans() {
      return (await call<PlanCard[] | null>('GET', '/plans')) ?? [];
    },
    entitlements: () => call<ShopEntitlements>('GET', '/plans/shop/entitlements'),
    async addOnOptions() {
      return (await call<AddOnOption[] | null>('GET', '/plans/shop/addon-options')) ?? [];
    },
    referralSummary: () => call<ReferralSummary>('GET', '/referrals/me'),
    async referralRewards() {
      const r = await call<ReferralRewards | null>('GET', '/referrals/rewards');
      return {
        pendingAmount: Number(r?.pendingAmount) || 0,
        creditedAmount: Number(r?.creditedAmount) || 0,
        rewards: r?.rewards ?? [],
      };
    },
    async wallet() {
      const w = await call<Wallet | null>('GET', '/plans/shop/wallet');
      return {
        availableBalance: Number(w?.availableBalance) || 0,
        reservedBalance: Number(w?.reservedBalance) || 0,
        outstandingClawback: Number(w?.outstandingClawback) || 0,
        entries: w?.entries ?? [],
      };
    },
    activeShop: () => call<ShopDetail>('GET', '/shops/active-shop'),
    updateActiveShop: (request) => call<ShopDetail>('PATCH', '/shops/active-shop', request),
  };
}
