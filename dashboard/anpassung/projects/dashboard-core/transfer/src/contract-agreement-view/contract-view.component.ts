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
 *       Factory-X Connector - asset names, transfer status and data view
 *
 */

import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { ContractAgreement, ContractNegotiation, IdResponse } from '@think-it-labs/edc-connector-client';
import { map, Observable, of, Subject, takeUntil } from 'rxjs';
import {
  ConsumerProviderSwitchComponent,
  DashboardStateService,
  EdcClientService,
  FilterInputComponent,
  ItemCountSelectorComponent,
  JsonldViewerComponent,
  ModalAndAlertService,
  PaginationComponent,
  Pair,
} from '@eclipse-edc/dashboard-core';
import { ContractAndTransferService } from '../contract-and-transfer.service';
import { ContractAgreementCardComponent, ContractInfo } from '../contract-agreement-card/contract-agreement-card.component';
import { ContractDataViewComponent } from '../contract-data-view/contract-data-view.component';
import { AsyncPipe, NgClass } from '@angular/common';
import { TransferProgressComponent } from '../transfer-progress/transfer-progress.component';
import { TransferCreateComponent } from '../transfer-create/transfer-create.component';

@Component({
  selector: 'lib-contract-agreement-view',
  standalone: true,
  imports: [
    FilterInputComponent,
    PaginationComponent,
    ContractAgreementCardComponent,
    AsyncPipe,
    NgClass,
    ConsumerProviderSwitchComponent,
    ItemCountSelectorComponent,
  ],
  templateUrl: './contract-view.component.html',
  styleUrl: './contract-view.component.css',
})
export class ContractViewComponent implements OnInit, OnDestroy {
  private readonly contractAndTransferService = inject(ContractAndTransferService);
  private readonly modalAndAlertService = inject(ModalAndAlertService);
  private readonly stateService = inject(DashboardStateService);
  private readonly edc = inject(EdcClientService);

  private readonly destroy$ = new Subject<void>();

  pairs$: Observable<Pair<ContractAgreement, ContractNegotiation>[]> = of([]);
  filteredPairs$: Observable<Pair<ContractAgreement, ContractNegotiation>[]> = of([]);
  pagePairs$: Observable<Pair<ContractAgreement, ContractNegotiation>[]> = of([]);
  pageItemCount = 15;
  initialized = false;
  contractType: 'CONSUMER' | 'PROVIDER' = 'CONSUMER';
  /** Asset name, transfers and loading state per agreement id. */
  infos: Record<string, ContractInfo> = {};
  /** Asset names per provider and asset id, survives reloads. */
  private readonly nameCache = new Map<string, string>();
  private loadRun = 0;

  async ngOnInit() {
    await this.fetchAgreements();
    this.stateService.currentEdcConfig$.pipe(takeUntil(this.destroy$)).subscribe(this.fetchAgreements.bind(this));
  }

  private async fetchAgreements(): Promise<void> {
    this.initialized = false;
    const negotiations = await this.contractAndTransferService.getAllContractNegotiations({
      '@type': 'QuerySpec',
      sortField: 'createdAt',
      sortOrder: 'DESC',
      filterExpression: [
        {
          '@type': 'Criterion',
          operandLeft: 'type',
          operator: '=',
          operandRight: this.contractType,
        },
        {
          '@type': 'Criterion',
          operandLeft: 'state',
          operator: '=',
          operandRight: 'FINALIZED',
        },
      ],
    });
    const pairs = await Promise.all(
      negotiations.map(async negotiation => {
        const agreement = await this.contractAndTransferService.getAgreementForNegotiation(negotiation.id);
        return [agreement, await this.edc.compact<ContractNegotiation>(negotiation)] as Pair<
          ContractAgreement,
          ContractNegotiation
        >;
      }),
    );
    this.initialized = true;
    this.pairs$ = this.filteredPairs$ = of(pairs);
    void this.loadInfos(pairs);
  }

  private nameKey(agreement: ContractAgreement): string {
    return `${agreement.providerId}|${agreement.assetId}`;
  }

  /** Loads asset names and transfers in the background, the cards appear right away. */
  private async loadInfos(pairs: Pair<ContractAgreement, ContractNegotiation>[]): Promise<void> {
    const run = ++this.loadRun;
    const type = this.contractType;
    const infos: Record<string, ContractInfo> = {};
    for (const [agreement] of pairs) {
      infos[agreement.id] = { loading: true, assetName: this.nameCache.get(this.nameKey(agreement)) };
    }
    this.infos = infos;

    const ownNames =
      type === 'PROVIDER'
        ? await this.contractAndTransferService.getOwnAssetNames().catch(() => new Map<string, string>())
        : undefined;

    await Promise.all(
      pairs.map(async ([agreement, negotiation]) => {
        const [name, transfers] = await Promise.all([
          this.assetName(agreement, negotiation, ownNames),
          this.contractAndTransferService.getTransfersForContract(agreement.id, type).catch(() => []),
        ]);
        if (run === this.loadRun) {
          this.infos[agreement.id] = { loading: false, assetName: name, transfers };
        }
      }),
    );
  }

  private async assetName(
    agreement: ContractAgreement,
    negotiation: ContractNegotiation,
    ownNames?: Map<string, string>,
  ): Promise<string | undefined> {
    if (ownNames) {
      return ownNames.get(agreement.assetId);
    }
    const key = this.nameKey(agreement);
    if (this.nameCache.has(key)) {
      return this.nameCache.get(key);
    }
    try {
      const dataset = await this.contractAndTransferService.getDataset(agreement, negotiation);
      const name = dataset.optionalValue<string>('edc', 'name');
      if (name) {
        this.nameCache.set(key, name);
      }
      return name;
    } catch {
      return undefined;
    }
  }

  private async refreshTransfers(agreementId: string): Promise<void> {
    const transfers = await this.contractAndTransferService
      .getTransfersForContract(agreementId, this.contractType)
      .catch(() => undefined);
    const info = this.infos[agreementId];
    if (transfers && info) {
      this.infos[agreementId] = { ...info, transfers };
    }
  }

  filter(searchText: string) {
    if (searchText) {
      const lower = searchText.toLowerCase();
      this.filteredPairs$ = this.pairs$.pipe(
        map(agreements =>
          agreements.filter(
            agreement =>
              agreement[0].id.toLowerCase().includes(lower) ||
              agreement[0].providerId.toLowerCase().includes(lower) ||
              agreement[0].consumerId.toLowerCase().includes(lower) ||
              agreement[0].assetId.toLowerCase().includes(lower) ||
              (this.infos[agreement[0].id]?.assetName ?? '').toLowerCase().includes(lower),
          ),
        ),
      );
    } else {
      this.filteredPairs$ = this.pairs$;
    }
  }

  paginationEvent(pageItems: Pair<ContractAgreement, ContractNegotiation>[]) {
    this.pagePairs$ = of(pageItems);
  }

  openDetails(agreement: ContractAgreement) {
    this.modalAndAlertService.openModal(JsonldViewerComponent, { jsonLdObject: agreement });
  }

  openDataView(pair: Pair<ContractAgreement, ContractNegotiation>) {
    const agreementId = pair[0].id;
    this.modalAndAlertService.openModal(
      ContractDataViewComponent,
      { agreement: pair[0], negotiation: pair[1], assetName: this.infos[agreementId]?.assetName },
      { transferStarted: () => void this.refreshTransfers(agreementId) },
      true,
      () => void this.refreshTransfers(agreementId),
    );
  }

  openTransferDialog(pair: Pair<ContractAgreement, ContractNegotiation>) {
    const callbacks = {
      transferId: (id: IdResponse) => {
        this.openProgressDialog(id, pair);
      },
    };
    this.modalAndAlertService.openModal(
      TransferCreateComponent,
      { agreement: pair[0], negotiation: pair[1] },
      callbacks,
    );
  }

  openProgressDialog(id: IdResponse, pair: Pair<ContractAgreement, ContractNegotiation>) {
    this.modalAndAlertService.openModal(
      TransferProgressComponent,
      { transferId: id, agreement: pair[0], negotiation: pair[1] },
      undefined,
      true,
      () => void this.refreshTransfers(pair[0].id),
    );
  }

  async onTypeChange(type: 'CONSUMER' | 'PROVIDER') {
    this.contractType = type;
    await this.fetchAgreements();
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
