/*
 *  Copyright (c) 2025 Fraunhofer-Gesellschaft zur Förderung der angewandten Forschung e.V.
 *
 *  This program and the accompanying materials are made available under the
 *  terms of the Apache License, Version 2.0 which is available at
 *  https://www.apache.org/licenses/LICENSE-2.0
 *
 *  SPDX-License-Identifier: Apache-2.0
 *
 *  Contributors:
 *       Fraunhofer-Gesellschaft zur Förderung der angewandten Forschung e.V. - initial API and implementation
 *       Factory-X Connector - card shows asset name, partner and transfer status
 *
 */

import { Component, EventEmitter, Input, Output } from '@angular/core';
import { ContractAgreement, ContractNegotiation, TransferProcess } from '@think-it-labs/edc-connector-client';
import { DatePipe, NgClass } from '@angular/common';

/** Additional information the contract view loads for each card. */
export interface ContractInfo {
  loading: boolean;
  assetName?: string;
  transfers?: TransferProcess[];
}

type StatusTone = 'none' | 'ok' | 'ready' | 'busy' | 'error';

@Component({
  selector: 'lib-contract-agreement-card',
  standalone: true,
  imports: [DatePipe, NgClass],
  templateUrl: './contract-agreement-card.component.html',
  styleUrl: './contract-agreement-card.component.css',
})
export class ContractAgreementCardComponent {
  @Input() agreement!: ContractAgreement;
  @Input() negotiation!: ContractNegotiation;
  @Input() showButtons = true;
  @Input() disableTransfer = false;
  /** CONSUMER: we received the asset, PROVIDER: we provided it. Without a value the card stays compact. */
  @Input() direction?: 'CONSUMER' | 'PROVIDER';
  @Input() info?: ContractInfo;

  @Output() detailsEvent = new EventEmitter<ContractAgreement>();
  @Output() transferEvent = new EventEmitter<ContractAgreement>();
  @Output() viewDataEvent = new EventEmitter<ContractAgreement>();

  get partnerId(): string {
    return this.direction === 'PROVIDER' ? this.agreement.consumerId : this.agreement.providerId;
  }

  /** Last segment of a DID, e.g. did:web:host:participant-g-01 becomes participant-g-01. */
  get partnerShort(): string {
    const id = this.partnerId ?? '';
    const parts = id.split(':');
    return parts[parts.length - 1] || id;
  }

  get title(): string {
    return this.info?.assetName || this.agreement.assetId;
  }

  get lastTransfer(): TransferProcess | undefined {
    return this.info?.transfers?.[0];
  }

  get lastTransferTime(): number | undefined {
    const transfer = this.lastTransfer;
    if (!transfer) {
      return undefined;
    }
    return transfer.optionalValue<number>('edc', 'stateTimestamp') ?? transfer.createdAt;
  }

  get status(): { label: string; tone: StatusTone; hint: string } {
    const transfer = this.lastTransfer;
    if (!transfer) {
      return {
        label: 'No transfer yet',
        tone: 'none',
        hint:
          this.direction === 'PROVIDER'
            ? 'The partner has not requested the data yet.'
            : 'Use "View data" to fetch the data.',
      };
    }
    switch (transfer.state) {
      case 'STARTED':
        return this.direction === 'PROVIDER'
          ? { label: 'Active', tone: 'ready', hint: 'The partner can fetch the data.' }
          : { label: 'Ready to fetch', tone: 'ready', hint: 'The data can be fetched right now.' };
      case 'COMPLETED':
      case 'DEPROVISIONED':
        return { label: 'Completed', tone: 'ok', hint: 'The last transfer finished.' };
      case 'TERMINATED':
      case 'TERMINATING':
        return {
          label: transfer.errorDetail ? 'Failed' : 'Terminated',
          tone: 'error',
          hint: transfer.errorDetail ?? 'The last transfer was terminated.',
        };
      case 'SUSPENDED':
      case 'SUSPENDING':
        return { label: 'Suspended', tone: 'busy', hint: 'The last transfer is suspended.' };
      default:
        return { label: 'In progress', tone: 'busy', hint: `State: ${transfer.state}` };
    }
  }

  get statusClass(): string {
    switch (this.status.tone) {
      case 'ready':
        return 'badge-success';
      case 'ok':
        return 'badge-info';
      case 'busy':
        return 'badge-warning';
      case 'error':
        return 'badge-error';
      default:
        return 'badge-ghost';
    }
  }

  get canViewData(): boolean {
    return this.direction === 'CONSUMER';
  }
}
