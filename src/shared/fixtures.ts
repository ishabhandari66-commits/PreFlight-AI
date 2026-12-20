import type {
  AssessmentReportData,
  CustomerFeedbackPayload,
  HistoricalIssueRecord,
  RetrievedContext,
} from './types';

export const SAMPLE_FEEDBACK: CustomerFeedbackPayload = {
  feedbackId: 'fb-2026-104',
  source: 'product-feedback-form',
  productArea: 'checkout',
  title: 'Payment deducted but order failed',
  description:
    'My payment gets deducted, but the order fails. Sometimes checkout keeps loading for over 30 seconds and then shows an unknown error.',
  stepsToReproduce: [
    'Add an item to cart and proceed to checkout',
    'Submit card payment on a slow mobile connection',
    'Observe spinner hanging and order failure message despite charge alert',
  ],
  severity: 'high',
  additionalContext: 'Occurred twice on Chrome mobile during evening peak traffic.',
  createdAt: '2026-12-16T09:15:00.000Z',
};

export const SAMPLE_HISTORICAL_RECORDS: HistoricalIssueRecord[] = [
  {
    recordId: 'hist-PAY-81',
    issueKey: 'PAY-81',
    issueId: '10081',
    title: 'Checkout spinner stuck after slow card confirmation',
    productArea: 'checkout',
    problemCategory: 'payment-order-consistency',
    createdAt: '2026-11-18T10:00:00.000Z',
    updatedAt: '2026-11-20T14:00:00.000Z',
    issueUrl: 'https://adityarwt000.atlassian.net/browse/PAY-81',
    fingerprint: {
      normalisedSummary:
        'checkout spinner stuck after slow card confirmation payment timeout order missing',
      symptoms: ['checkout spinner stuck', 'slow payment gateway response', 'order not created'],
      affectedComponents: ['checkout-service', 'payment-gateway-client'],
      errorText: 'GATEWAY_TIMEOUT_504',
      tags: ['checkout', 'payment', 'timeout', 'idempotency'],
    },
    attemptedSolution: {
      selectedOptionId: 'option-2',
      approach: 'Increased frontend checkout request timeout from 10s to 30s with single client retry',
      implementationNotes:
        'Adjusted axios timeout in CheckoutForm and enabled 1 automatic retry on network error.',
      prUrl: 'https://bitbucket.org/example/commerce/pull-requests/81',
      changedFiles: ['src/ui/CheckoutForm.tsx'],
      responsibleParty: 'Checkout Team',
    },
    outcome: {
      status: 'Partially successful',
      summary:
        'Reduced UI timeout errors by 40%, but users clicking retry or hitting slow webhooks still triggered duplicate charge incidents until idempotency key validation is implemented.',
      evidence: 'Post-release telemetry showed 3 duplicate capture incidents within 48 hours.',
      recordedAt: '2026-11-20T14:00:00.000Z',
    },
    sideEffects: {
      regressions: ['Duplicate charge risk on slow retry'],
      incidents: ['INC-402: Duplicate card charge on network retry'],
      performanceChanges: 'Longer perceived wait time during gateway degradation',
      dataIssues: 'Orphaned payment intent records without linked order IDs',
      dependentComponents: ['orders-service', 'refund-reconciliation-job'],
    },
    validation: {
      testsExecuted: ['Slow network checkout E2E test', 'Unit test for timeout configuration'],
      results: 'Passed in staging; duplicate capture surfaced in production traffic',
      environment: 'staging + production',
      releaseRollbackNotes: 'Kept timeout increase; disabled auto-retry via feature flag',
    },
    provenance: {
      recordedBy: 'Engineering Lead (Human Confirmed)',
      recordedAt: '2026-11-20T14:00:00.000Z',
      sourceRefs: ['PAY-81', 'PR-81'],
      provenanceType: 'human-confirmed',
      verified: true,
      corrections: [],
    },
  },
];

export const SAMPLE_RETRIEVED_CONTEXT: RetrievedContext = {
  correlationId: 'corr-fixture-001',
  issueKey: 'PAY-104',
  issueId: '10104',
  projectKey: 'PAY',
  feedback: SAMPLE_FEEDBACK,
  jira: {
    status: {
      availability: 'available',
      itemCount: 1,
      checkedAt: '2026-12-16T09:16:00.000Z',
    },
    relatedIssues: [
      {
        key: 'PAY-81',
        id: '10081',
        summary: 'Checkout spinner stuck after slow card confirmation',
        status: 'Done',
        issueType: 'Bug',
        priority: 'High',
        labels: ['checkout', 'payment'],
        components: ['checkout-service'],
        descriptionSnippet:
          'Users see an endless loading spinner when the payment provider takes over 10 seconds.',
        resolution: 'Done',
        updatedAt: '2026-11-20T14:00:00.000Z',
        url: 'https://adityarwt000.atlassian.net/browse/PAY-81',
      },
    ],
    components: ['checkout-service'],
    labels: ['preflight-ai', 'customer-feedback', 'checkout'],
  },
  confluence: {
    status: {
      availability: 'available',
      itemCount: 1,
      checkedAt: '2026-12-16T09:16:05.000Z',
    },
    pages: [
      {
        id: 'conf-201',
        title: 'ADR-014: Checkout Payment & Order State Reconciliation',
        spaceKey: 'ENG',
        excerpt:
          'Payment capture happens via payment-gateway-client before order persistence in orders-database. Every checkout submission must carry a deterministic idempotencyKey.',
        lastUpdated: '2026-10-12T12:00:00.000Z',
        url: 'https://adityarwt000.atlassian.net/wiki/spaces/ENG/pages/201',
      },
    ],
  },
  bitbucket: {
    status: {
      availability: 'available',
      itemCount: 2,
      checkedAt: '2026-12-16T09:16:10.000Z',
    },
    repository: 'example/commerce',
    branch: 'main',
    commitSha: 'a1b2c3d',
    files: [
      {
        path: 'src/services/checkoutService.ts',
        repository: 'example/commerce',
        branch: 'main',
        commitSha: 'a1b2c3d',
        snippet:
          'export async function submitCheckout(cartId: string, paymentToken: string) { const charge = await paymentClient.capture(paymentToken); return orderRepo.createOrder(cartId, charge.id); }',
        url: 'https://bitbucket.org/example/commerce/src/main/src/services/checkoutService.ts',
      },
      {
        path: 'src/controllers/orderController.ts',
        repository: 'example/commerce',
        branch: 'main',
        commitSha: 'a1b2c3d',
        snippet:
          'router.post("/checkout", async (req, res) => { const order = await submitCheckout(req.body.cartId, req.body.paymentToken); res.json(order); });',
        url: 'https://bitbucket.org/example/commerce/src/main/src/controllers/orderController.ts',
      },
    ],
    pullRequests: [
      {
        id: 81,
        title: 'Increase checkout timeout to 30s',
        state: 'MERGED',
        summary: 'Mitigates premature client timeout on slow mobile networks.',
        updatedAt: '2026-11-19T11:00:00.000Z',
        changedFiles: ['src/ui/CheckoutForm.tsx'],
        url: 'https://bitbucket.org/example/commerce/pull-requests/81',
      },
    ],
    commits: [
      {
        hash: 'a1b2c3d',
        message: 'fix(checkout): extend client timeout to 30s',
        date: '2026-11-19T10:30:00.000Z',
        url: 'https://bitbucket.org/example/commerce/commits/a1b2c3d',
      },
    ],
  },
  historicalRecords: SAMPLE_HISTORICAL_RECORDS,
  retrievedAt: '2026-12-16T09:16:15.000Z',
};

export const SAMPLE_ASSESSMENT: AssessmentReportData = {
  issueKey: 'PAY-104',
  status: 'assessment_ready',
  correlationId: 'corr-fixture-001',
  providerUsed: 'fixture',
  generatedAt: '2026-12-16T09:18:00.000Z',
  feasibility: {
    status: 'solvable',
    reason:
      'Retrieved checkoutService.ts and ADR-014 confirm payment capture occurs prior to order persistence without idempotency enforcement.',
    assumptions: ['Payment gateway supports client-supplied idempotency keys.'],
    unknowns: ['Whether webhook callbacks also trigger order creation asynchronously.'],
    missingEvidence: ['Production gateway timeout logs and webhook handler source code.'],
  },
  affectedComponents: [
    {
      name: 'Checkout Orchestration (src/services/checkoutService.ts)',
      layer: 'service',
      confidence: 'Confirmed',
      verified: true,
      evidence: 'Retrieved Bitbucket file shows payment capture followed directly by orderRepo.createOrder.',
      sourceUrl: 'https://bitbucket.org/example/commerce/src/main/src/services/checkoutService.ts',
    },
    {
      name: 'Order Persistence & API Boundary (src/controllers/orderController.ts)',
      layer: 'api',
      confidence: 'Confirmed',
      verified: true,
      evidence: 'Retrieved Bitbucket controller directly invokes submitCheckout on POST /checkout.',
      sourceUrl: 'https://bitbucket.org/example/commerce/src/main/src/controllers/orderController.ts',
    },
  ],
  problem: {
    summary:
      'Customer payment charge completes while order persistence fails or times out, leaving checkout loading indefinitely without an order record.',
    affectedUserJourney: 'Checkout → Card Payment Submission → Order Confirmation',
    category: 'payment-order-consistency',
    severity: 'high',
    reproductionDetails: SAMPLE_FEEDBACK.stepsToReproduce,
    feasibility: {
      status: 'solvable',
      reason:
        'Retrieved checkoutService.ts and ADR-014 confirm payment capture occurs prior to order persistence without idempotency enforcement.',
      assumptions: ['Payment gateway supports client-supplied idempotency keys.'],
      unknowns: ['Whether webhook callbacks also trigger order creation asynchronously.'],
      missingEvidence: ['Production gateway timeout logs and webhook handler source code.'],
    },
    affectedComponents: [
      {
        name: 'Checkout Orchestration (src/services/checkoutService.ts)',
        layer: 'service',
        confidence: 'Confirmed',
        verified: true,
        evidence: 'Retrieved Bitbucket file shows payment capture followed directly by orderRepo.createOrder.',
        sourceUrl: 'https://bitbucket.org/example/commerce/src/main/src/services/checkoutService.ts',
      },
      {
        name: 'Order Persistence & API Boundary (src/controllers/orderController.ts)',
        layer: 'api',
        confidence: 'Confirmed',
        verified: true,
        evidence: 'Retrieved Bitbucket controller directly invokes submitCheckout on POST /checkout.',
        sourceUrl: 'https://bitbucket.org/example/commerce/src/main/src/controllers/orderController.ts',
      },
    ],
    unknowns: [
      'Confirm whether the payment gateway supports idempotency keys on capture endpoints.',
      'Verify whether a background reconciliation job already polls orphaned charges.',
    ],
  },
  solutions: [
    {
      id: 'option-1',
      title: 'Idempotency Key Validation + Order State Reconciliation',
      description:
        'Enforce a deterministic idempotency key in orderController and persist a pending checkout record before payment capture, reconciling state on failure or retry.',
      howItWorks:
        'Create a pending order row keyed by idempotencyKey before calling paymentClient.capture, update status on completion, and return the existing order on duplicate retries.',
      benefits: [
        'Prevents duplicate charges on retry',
        'Eliminates orphaned payments without order records',
        'Aligned with ADR-014',
      ],
      prerequisites: ['Unique constraint on idempotency_key in orders store'],
      tradeOffs: ['Requires schema/index verification and careful TTL/key scoping'],
      requiredChanges: [
        'Validate Idempotency-Key header in orderController.ts',
        'Persist pending order state before capture in checkoutService.ts',
      ],
      affectedFiles: ['src/services/checkoutService.ts', 'src/controllers/orderController.ts'],
      codeImpactDetails: [
        {
          path: 'src/services/checkoutService.ts',
          functions: ['submitCheckout'],
          branch: 'main',
          commitSha: 'a1b2c3d',
          sourceUrl: 'https://bitbucket.org/example/commerce/src/main/src/services/checkoutService.ts',
          confidence: 'Confirmed',
          reason: 'Contains payment capture and order creation orchestration.',
        },
      ],
      dependencies: ['payment-gateway-client', 'orders-database'],
      risks: ['Incorrect idempotency key scoping could block legitimate repeat purchases'],
      detailedRisks: [
        {
          category: 'data_consistency',
          description: 'Improper idempotency key scoping could conflate separate carts.',
          severity: 'medium',
          mitigation: 'Scope idempotency key to cartId + checkout attempt UUID.',
        },
        {
          category: 'api_contract',
          description: 'Clients must supply or gracefully default an idempotency key.',
          severity: 'low',
          mitigation: 'Support optional header with server-derived fallback per cart version.',
        },
      ],
      effort: 'medium',
      blastRadius: 'medium',
      regressionRisk: 'low',
      reversibility: 'high',
      tests: [
        'Unit test: duplicate submitCheckout call with same idempotencyKey returns single order',
        'Integration test: orderRepo failure after capture marks payment for reconciliation',
        'API test: POST /checkout handles missing and repeated Idempotency-Key headers',
      ],
      validationPlan: [
        { type: 'unit', description: 'Verify duplicate idempotencyKey returns cached order without double capture' },
        { type: 'integration', description: 'Simulate DB failure after payment capture and verify reconciliation state' },
        { type: 'api', description: 'Validate POST /checkout retry idempotency contract' },
        { type: 'database', description: 'Verify unique constraint on idempotency_key under concurrent inserts' },
        { type: 'e2e', description: 'Simulate slow network retry during checkout flow' },
      ],
      evidence: [
        {
          label: 'ADR-014 requires deterministic idempotencyKey on checkout',
          confidence: 'Confirmed',
          sourceType: 'confluence',
          url: 'https://adityarwt000.atlassian.net/wiki/spaces/ENG/pages/201',
        },
        {
          label: 'src/services/checkoutService.ts lacks idempotency check before capture',
          confidence: 'Confirmed',
          sourceType: 'bitbucket',
          url: 'https://bitbucket.org/example/commerce/src/main/src/services/checkoutService.ts',
        },
      ],
    },
    {
      id: 'option-2',
      title: 'Extend Timeout & Add Automatic Refund Fallback Only',
      description:
        'Keep the current synchronous checkout sequence and issue an immediate gateway refund whenever orderRepo.createOrder throws.',
      howItWorks:
        'Wrap orderRepo.createOrder in a try/catch block that invokes paymentClient.refund(charge.id) on error.',
      benefits: ['Smaller diff with no database schema change'],
      prerequisites: ['Gateway refund endpoint availability'],
      tradeOffs: [
        'Does not protect against process crashes or network drops between capture and refund',
        'Does not prevent duplicate charges on client retries (same gap seen in PAY-81)',
      ],
      requiredChanges: ['Add refund catch block in src/services/checkoutService.ts'],
      affectedFiles: ['src/services/checkoutService.ts'],
      codeImpactDetails: [
        {
          path: 'src/services/checkoutService.ts',
          functions: ['submitCheckout'],
          branch: 'main',
          commitSha: 'a1b2c3d',
          sourceUrl: 'https://bitbucket.org/example/commerce/src/main/src/services/checkoutService.ts',
          confidence: 'Confirmed',
          reason: 'Direct error handling around order creation.',
        },
      ],
      dependencies: ['payment-gateway-client'],
      risks: ['Refund call itself can fail, still leaving an inconsistent state'],
      detailedRisks: [
        {
          category: 'regression',
          description: 'Client retries can still double-charge as observed in PAY-81.',
          severity: 'high',
        },
      ],
      effort: 'low',
      blastRadius: 'low',
      regressionRisk: 'high',
      reversibility: 'high',
      tests: ['Unit test: order creation error triggers refund attempt'],
      validationPlan: [
        { type: 'unit', description: 'Verify refund is invoked when orderRepo.createOrder rejects' },
        { type: 'regression', description: 'Test concurrent retry behavior under slow gateway latency' },
      ],
      evidence: [
        {
          label: 'PAY-81 showed timeout/retry workarounds alone left duplicate charge risk',
          confidence: 'Confirmed',
          sourceType: 'history',
          url: 'https://adityarwt000.atlassian.net/browse/PAY-81',
        },
      ],
    },
  ],
  historicalMatches: [
    {
      recordId: 'hist-PAY-81',
      issueKey: 'PAY-81',
      title: 'Checkout spinner stuck after slow card confirmation',
      outcome: 'Partially successful',
      attemptedApproach: 'Increased frontend timeout from 10s to 30s with single client retry',
      matchReason: 'Same checkout product area and matching timeout/duplicate-charge symptom fingerprint.',
      similarityScore: 0.89,
      summary:
        'Timeout increase reduced spinner hangs but left duplicate charge risk until idempotency checks are implemented.',
      changedFiles: ['src/ui/CheckoutForm.tsx'],
      sideEffects: ['Duplicate charge risk on slow retry (INC-402)'],
      validationResults: 'Passed in staging; duplicate capture surfaced in production',
      provenanceType: 'human-confirmed',
      issueUrl: 'https://adityarwt000.atlassian.net/browse/PAY-81',
      prUrl: 'https://bitbucket.org/example/commerce/pull-requests/81',
      recordedAt: '2026-11-20T14:00:00.000Z',
    },
  ],
  recommendation: {
    optionId: 'option-1',
    rationale:
      'Option 1 directly resolves payment-order inconsistency and retry safety while aligning with ADR-014 and lessons learned from PAY-81, with high reversibility and lower regression risk than reactive refunds alone.',
    comparisonMatrix: [
      {
        optionId: 'option-1',
        problemFit: 'high',
        evidenceStrength: 'Confirmed',
        effort: 'medium',
        codeImpact: 'medium',
        blastRadius: 'medium',
        regressionRisk: 'low',
        reversibility: 'high',
      },
      {
        optionId: 'option-2',
        problemFit: 'medium',
        evidenceStrength: 'Likely',
        effort: 'low',
        codeImpact: 'low',
        blastRadius: 'low',
        regressionRisk: 'high',
        reversibility: 'high',
      },
    ],
    caveat:
      'Recommendation is based on retrieved Jira, Confluence, Bitbucket, and historical evidence—not mathematical certainty. Confirm gateway idempotency support before coding.',
    evidence: [
      {
        label: 'Confirmed by ADR-014, checkoutService.ts, and human-confirmed PAY-81 outcome',
        confidence: 'Confirmed',
        sourceType: 'history',
      },
    ],
  },
  evidence: [
    {
      label: 'ADR-014: Checkout Payment & Order State Reconciliation',
      confidence: 'Confirmed',
      sourceType: 'confluence',
      url: 'https://adityarwt000.atlassian.net/wiki/spaces/ENG/pages/201',
    },
    {
      label: 'src/services/checkoutService.ts (main@a1b2c3d)',
      confidence: 'Confirmed',
      sourceType: 'bitbucket',
      url: 'https://bitbucket.org/example/commerce/src/main/src/services/checkoutService.ts',
    },
    {
      label: 'PAY-81 recorded outcome (Partially successful)',
      confidence: 'Confirmed',
      sourceType: 'history',
      url: 'https://adityarwt000.atlassian.net/browse/PAY-81',
    },
  ],
  openQuestions: [
    'Does the payment gateway capture API enforce client-supplied idempotency keys?',
    'Is there an existing asynchronous webhook handler that reconciles orphaned charges?',
  ],
};
