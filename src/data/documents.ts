import type { IncomingDocument } from '../types';

const now = Date.now();

function minutesAgo(minutes: number): string {
  return new Date(now - minutes * 60_000).toISOString();
}

export const PRESET_DOCUMENTS: IncomingDocument[] = [
  {
    id: 'doc_msa_vertex',
    title: 'Master Services Agreement',
    filename: 'VertexFab_Master_Services_Agreement.pdf',
    counterpartyHint: 'Vertex Fabrication Group LLC',
    receivedAt: minutesAgo(18),
    pages: 12,
    channel: 'Email intake',
    sizeLabel: '2.4 MB',
    preset: true,
    text: `MASTER SERVICES AGREEMENT

This Master Services Agreement ("Agreement") is entered into by and between Minutehouse, Inc., a Delaware corporation ("Company"), and Vertex Fabrication Group LLC, a Nevada limited liability company ("Supplier"), effective March 14, 2026.

1. SCOPE OF SERVICES
Supplier shall provide precision sheet-metal fabrication, assembly, and inbound logistics support for Company's Minneapolis production facility. Volumes and service levels are defined in Exhibit A.

2. FEES AND PAYMENT
Company shall pay Supplier a fixed annual program fee of USD 1,250,000.00, invoiced monthly in arrears. Payment terms are Net 45 from receipt of a valid invoice.

3. TERM AND RENEWAL
The Initial Term begins on the Effective Date and continues for twenty-four (24) months. The Agreement shall automatically renew for successive twelve (12) month periods unless either party provides written notice of non-renewal at least sixty (60) days prior to the renewal date of March 14, 2028.

4. INDEMNIFICATION
Section 9.2 — Supplier shall indemnify, defend, and hold harmless Company and its officers, directors, and affiliates from and against any and all claims, damages, losses, and expenses arising out of Supplier's performance, including claims for bodily injury, property damage, and intellectual property infringement. Supplier's indemnification obligations under this Section are uncapped and shall survive termination.

5. GOVERNING LAW
This Agreement shall be governed by and construed in accordance with the laws of the State of Delaware, without regard to conflict-of-law principles. Venue shall lie exclusively in New Castle County.

6. TAX INFORMATION
Supplier federal Tax ID: 84-2917043. Supplier remittance instructions are attached as Exhibit C and require dual approval for any banking change.

Primary contact: Dana Whitfield, VP Commercial, dana.whitfield@vertexfab.com, +1 (612) 555-0148.`,
  },
  {
    id: 'doc_claim_pacificrim',
    title: 'Supply-Chain Discrepancy Claim',
    filename: 'PRC-2026-1187_Discrepancy_Claim.eml',
    counterpartyHint: 'Pacific Rim Components Ltd.',
    receivedAt: minutesAgo(6),
    pages: 3,
    channel: 'Supplier portal',
    sizeLabel: '486 KB',
    preset: true,
    text: `URGENT — SUPPLY CHAIN DISCREPANCY CLAIM

From: Pacific Rim Components Ltd.
To: Minutehouse Procurement — Tier 1 Escalations
Date: December 1, 2026
Reference: Claim PRC-2026-1187 / PO MH-PO-44821

Pacific Rim Components Ltd. hereby submits a formal discrepancy claim regarding shipment MH-SHP-99214 delivered to the Minneapolis DC on November 27, 2026. The shipment contained 4,120 units against an ordered quantity of 5,000 units, a shortage of 880 units. The carrier's proof of delivery was signed without exception, and our dock audit indicates the master cartons were sealed at origin.

We assess the commercial impact at USD 184,500.00, comprising shortage value, expedite freight, and line-down risk at the Company's assembly cell 4. This matter is urgent: the affected line will stop on December 8, 2026 if replacement units are not released by December 5, 2026.

We request: (1) written acknowledgment within 24 hours; (2) joint review of the origin loading video; (3) replacement allocation from the Reno buffer stock; and (4) confirmation of the claim resolution owner.

For site access credentialing, the assigned on-site technician's SSN is 552-84-4821. Please treat this record as confidential. Escalation contact: Marcus Lee, Director of Supply Assurance, marcus.lee@pacificrimcomponents.com, +1 (206) 555-0192.

Governing law for this purchase order: State of Washington.`,
  },
  {
    id: 'doc_rfp_helios',
    title: 'Enterprise RFP — Security Questionnaire',
    filename: 'HHS-SEC-2026-044_Security_RFP.pdf',
    counterpartyHint: 'Helios Health Systems, Inc.',
    receivedAt: minutesAgo(42),
    pages: 8,
    channel: 'Procurement inbox',
    sizeLabel: '1.1 MB',
    preset: true,
    text: `ENTERPRISE RFP — SECURITY QUESTIONNAIRE

Issued by: Helios Health Systems, Inc.
RFP Reference: HHS-SEC-2026-044
Submission deadline: December 18, 2026, 5:00 PM ET
Estimated annual contract value: USD 480,000.00

Helios Health Systems, Inc. invites Minutehouse to respond to the following enterprise security questionnaire. Responses must be submitted through the Helios supplier portal and will be evaluated by the CISO office.

1. Data protection. Describe encryption in transit and at rest for all protected health information (PHI). Confirm AES-256 at rest and TLS 1.3 in transit.
2. Certifications. Provide current SOC 2 Type II report and ISO 27001 certificate. Identify any open exceptions and remediation dates.
3. Subprocessors. List all subprocessors with access to PHI, their hosting regions, and the contractual flow-down of HIPAA obligations.
4. Access control. Confirm role-based access control, mandatory MFA for administrative accounts, and quarterly access reviews.
5. Incident response. Provide the security incident notification timeline. Helios requires notification within 24 hours of confirmed unauthorized access.
6. Business continuity. Provide RTO and RPO targets for the document intake platform and evidence of annual failover testing.
7. Insurance. Confirm cyber liability coverage of at least USD 5,000,000.00 per occurrence.

Primary evaluator: Priya Raman, CISO Office, priya.raman@helioshealth.com. Governing law for any resulting agreement: State of New York.`,
  },
];
