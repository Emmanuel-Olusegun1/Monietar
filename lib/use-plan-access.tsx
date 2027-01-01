'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

export type ClientPlan =
  | 'retail-starter'
  | 'growing-merchant'
  | 'borderless-pro';

export type PlanSubscription = {
  id: string;
  plan: string;
  billing_cycle: string;
  currency: string;
  amount: number;
  status: string;
  starts_at: string | null;
  ends_at: string | null;
  cancelled_at: string | null;
};

type PlanAccessResponse = {
  plan: string;
  features: Record<string, boolean>;
  subscription: PlanSubscription | null;
};

type PlanAccessState = {
  plan: ClientPlan;
  features: Record<string, boolean>;
  subscription: PlanSubscription | null;
  loading: boolean;
  error: string | null;
};

const PlanAccessContext = createContext<PlanAccessState | null>(null);
const PLAN_ACCESS_STALE_TIME_MS = 60_000;

function normalizePlan(value: unknown): ClientPlan {
  if (value === 'growing_merchant') return 'growing-merchant';
  if (value === 'borderless_pro') return 'borderless-pro';
  return 'retail-starter';
}

export function PlanAccessProvider({ children }: { children: ReactNode }) {
  const [plan, setPlan] = useState<ClientPlan>('retail-starter');
  const [features, setFeatures] = useState<Record<string, boolean>>({});
  const [subscription, setSubscription] =
    useState<PlanSubscription | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const lastSuccessAt = useRef(0);
  const hasLoadedSuccessfully = useRef(false);
  const requestInFlight = useRef<Promise<void> | null>(
    null,
  );

  useEffect(() => {
    let mounted = true;

    async function loadPlanAccess(force = false): Promise<void> {
      if (requestInFlight.current) {
        return requestInFlight.current;
      }

      if (
        !force &&
        lastSuccessAt.current > 0 &&
        Date.now() - lastSuccessAt.current < PLAN_ACCESS_STALE_TIME_MS
      ) {
        return;
      }

      const request = (async () => {
        try {
          const response = await fetch('/api/plan/access', {
            cache: 'no-store',
          });
          const result = (await response.json()) as
            | PlanAccessResponse
            | { error?: string };

          if (!response.ok || !('plan' in result)) {
            throw new Error(
              'error' in result && result.error
                ? result.error
                : 'Unable to load your current plan.',
            );
          }

          if (mounted) {
            setPlan(normalizePlan(result.plan));
            setFeatures(result.features);
            setSubscription(result.subscription);
            setError(null);
            hasLoadedSuccessfully.current = true;
            lastSuccessAt.current = Date.now();
          }
        } catch (loadError) {
          if (mounted) {
            if (!hasLoadedSuccessfully.current) {
              setPlan('retail-starter');
              setFeatures({});
              setSubscription(null);
            }
            setError(
              loadError instanceof Error
                ? loadError.message
                : 'Unable to load your current plan.',
            );
          }
        } finally {
          if (mounted) setLoading(false);
        }
      })();

      requestInFlight.current = request;
      try {
        await request;
      } finally {
        if (requestInFlight.current === request) {
          requestInFlight.current = null;
        }
      }
    }

    void loadPlanAccess(true);
    const refreshInterval = window.setInterval(
      () => void loadPlanAccess(),
      5 * 60 * 1000,
    );
    const refreshOnFocus = () => void loadPlanAccess();
    const refreshOnVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void loadPlanAccess();
      }
    };
    window.addEventListener('focus', refreshOnFocus);
    document.addEventListener(
      'visibilitychange',
      refreshOnVisibilityChange,
    );

    return () => {
      mounted = false;
      window.clearInterval(refreshInterval);
      window.removeEventListener('focus', refreshOnFocus);
      document.removeEventListener(
        'visibilitychange',
        refreshOnVisibilityChange,
      );
    };
  }, []);

  const value = useMemo(
    () => ({ plan, features, subscription, loading, error }),
    [plan, features, subscription, loading, error],
  );

  return (
    <PlanAccessContext.Provider value={value}>
      {children}
    </PlanAccessContext.Provider>
  );
}

export function usePlanAccess(): PlanAccessState {
  const access = useContext(PlanAccessContext);

  if (!access) {
    throw new Error('usePlanAccess must be used inside PlanAccessProvider.');
  }

  return access;
}
