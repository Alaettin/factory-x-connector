/*
 *  Factory-X Connector: shows the data of a received contract directly in the dashboard.
 *
 *  Uses a started pull transfer of the contract or starts one, reads its EDR (endpoint and token,
 *  auto refreshed) and fetches the data server side through the nginx route /edr-fetch.
 *
 *  SPDX-License-Identifier: Apache-2.0
 */

import { Component, EventEmitter, Input, OnChanges, OnDestroy, Output, inject } from '@angular/core';
import { ContractAgreement, ContractNegotiation, TransferProcessInput } from '@think-it-labs/edc-connector-client';
import { HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ContractAndTransferService } from '../contract-and-transfer.service';

const PULL_TYPE = 'HttpData-PULL';
const WAIT_SECONDS = 45;

@Component({
  selector: 'lib-contract-data-view',
  standalone: true,
  templateUrl: './contract-data-view.component.html',
})
export class ContractDataViewComponent implements OnChanges, OnDestroy {
  private readonly transferService = inject(ContractAndTransferService);

  @Input() agreement!: ContractAgreement;
  @Input() negotiation!: ContractNegotiation;
  @Input() assetName?: string;
  /** Emits when a new transfer was started, so the list can refresh the status. */
  @Output() transferStarted = new EventEmitter<string>();

  step = '';
  error?: string;
  body?: string;
  contentType?: string;
  transferId?: string;
  elapsedMs?: number;
  private destroyed = false;
  private started = false;

  async ngOnChanges() {
    if (this.agreement && this.negotiation && !this.started) {
      this.started = true;
      await this.load(false);
    }
  }

  async reload() {
    await this.load(true);
  }

  private async load(forceNewTransfer: boolean) {
    this.error = undefined;
    this.body = undefined;
    const begin = Date.now();
    try {
      this.transferId = forceNewTransfer ? undefined : await this.findStartedPullTransfer();
      if (!this.transferId) {
        this.transferId = await this.startPullTransfer();
      }
      this.step = 'Fetching data from the partner…';
      const edr = await this.transferService.getEdrAddress(this.transferId);
      const response = await firstValueFrom(this.transferService.fetchWithEdr(edr));
      this.contentType = response.headers.get('content-type') ?? undefined;
      this.body = this.pretty(response.body ?? '');
      this.elapsedMs = Date.now() - begin;
      this.step = '';
    } catch (e) {
      this.step = '';
      this.error = this.describe(e);
    }
  }

  private async findStartedPullTransfer(): Promise<string | undefined> {
    this.step = 'Looking for an open transfer…';
    const transfers = await this.transferService.getTransfersForContract(this.agreement.id, 'CONSUMER');
    const open = transfers.find(
      t => t.state === 'STARTED' && t.optionalValue<string>('edc', 'transferType') === PULL_TYPE,
    );
    return open?.id;
  }

  private async startPullTransfer(): Promise<string> {
    if (!this.negotiation.counterPartyAddress) {
      throw new Error('The negotiation of this contract has no partner address.');
    }
    this.step = 'Starting a transfer…';
    const input: TransferProcessInput = {
      counterPartyId: this.agreement.providerId,
      counterPartyAddress: this.negotiation.counterPartyAddress,
      assetId: this.agreement.assetId,
      contractId: this.agreement.id,
      transferType: PULL_TYPE,
    };
    const id = (await this.transferService.initiateTransferProcess(input)).id;
    this.transferStarted.emit(id);
    this.step = 'Waiting for the partner to open the transfer…';
    const deadline = Date.now() + WAIT_SECONDS * 1000;
    while (!this.destroyed && Date.now() < deadline) {
      const state = (await this.transferService.getTransferProcessState(id)).state;
      if (state === 'STARTED') {
        return id;
      }
      if (state === 'TERMINATED' || state === 'TERMINATING') {
        const transfer = await this.transferService.getTransferProcess(id);
        throw new Error(`The partner terminated the transfer. ${transfer.errorDetail ?? ''}`.trim());
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    throw new Error(`The transfer did not start within ${WAIT_SECONDS} seconds (transfer ${id}).`);
  }

  private pretty(text: string): string {
    try {
      return JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      return text;
    }
  }

  private describe(e: unknown): string {
    if (e instanceof HttpErrorResponse) {
      const detail = typeof e.error === 'string' ? e.error : JSON.stringify(e.error);
      return `HTTP ${e.status}: ${detail || e.message}`;
    }
    if (e instanceof Error) {
      return e.message;
    }
    return String(e);
  }

  get sizeLabel(): string {
    const bytes = new Blob([this.body ?? '']).size;
    return bytes > 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${bytes} B`;
  }

  download() {
    if (this.body === undefined) {
      return;
    }
    const isJson = (this.contentType ?? '').includes('json') || this.body.trimStart().startsWith('{');
    const blob = new Blob([this.body], { type: isJson ? 'application/json' : (this.contentType ?? 'text/plain') });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${this.agreement.assetId.replace(/[^\w.-]+/g, '_')}${isJson ? '.json' : ''}`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async copy() {
    if (this.body !== undefined) {
      await navigator.clipboard.writeText(this.body);
    }
  }

  ngOnDestroy() {
    this.destroyed = true;
  }
}
