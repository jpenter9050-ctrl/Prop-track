import React from 'react';
import { CalendarPlus, CheckCircle2, MessageCircle, TrendingUp } from 'lucide-react';
import { buildWhatsAppPitchUrl, formatClientPrice } from '../lib/crmUtils';
import { ClientRecord, DealType, SmartMatch } from '../types/client';

interface SmartMatchesViewProps {
  matches: SmartMatch[];
  onScheduleMatchVisit: (buyer: ClientRecord, seller: ClientRecord) => void;
}

export const SmartMatchesView: React.FC<SmartMatchesViewProps> = ({
  matches,
  onScheduleMatchVisit,
}) => {
  return (
    <div className="space-y-3">
      {matches.map(({ buyer, seller, isStretch, priceDelta, matchScore, bhkNote }) => {
        const dealType = seller.dealType || DealType.SELL;
        const isRent = dealType === DealType.RENT;

        return (
          <article
            key={`${buyer.id}_${seller.id}`}
            className="bg-white rounded-xl border border-slate-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 flex-1">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-sky-700">
                    {isRent ? 'Tenant Demand · Rent' : 'Buyer Demand · Buy'}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    Budget {formatClientPrice(buyer.price, dealType)}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900">{buyer.name}</p>
                <p className="text-xs text-slate-600">
                  {buyer.propertyType}
                  {buyer.config ? ` · ${buyer.config}` : ''} · {buyer.location}
                </p>
                <p className="text-xs font-mono tabular-nums text-slate-500">
                  {buyer.phone}
                </p>
              </div>

              <div className="space-y-1 md:border-l md:border-slate-200 md:pl-5 pt-4 md:pt-0 border-t md:border-t-0 border-slate-100">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-emerald-700">
                    {isRent ? 'Owner Property · Rent' : 'Seller Property · Sell'}
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-slate-900">
                    {isRent ? 'Rent ' : 'Ask '}
                    {formatClientPrice(seller.price, dealType)}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900">{seller.name}</p>
                <p className="text-xs text-slate-600">
                  {seller.propertyType}
                  {seller.config ? ` · ${seller.config}` : ''} · {seller.location}
                </p>
                <p className="text-xs font-mono tabular-nums text-slate-500">
                  {seller.phone}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end justify-between gap-2.5 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 shrink-0">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-medium">
                <span className="font-mono tabular-nums font-semibold text-indigo-700">
                  {matchScore}% Match
                </span>
                <span className="text-slate-300" aria-hidden="true">·</span>
                {bhkNote && (
                  <>
                    <span className="text-slate-700">{bhkNote}</span>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                  </>
                )}
                {isStretch ? (
                  <span className="inline-flex items-center gap-1 text-amber-700">
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>+15% ({formatClientPrice(Math.abs(priceDelta), dealType)} over)</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>In Budget</span>
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => onScheduleMatchVisit(buyer, seller)}
                  className="w-full sm:w-auto px-3.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <CalendarPlus className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span>Remind Visit</span>
                </button>
                <a
                  href={buildWhatsAppPitchUrl(buyer, seller)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full sm:w-auto px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors text-center"
                >
                  <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{isRent ? 'Pitch Rental to Tenant' : 'Pitch Property to Buyer'}</span>
                </a>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
};

