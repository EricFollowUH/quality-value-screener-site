STABLECOIN_TEMPLATE = 'Stablecoins / financial infrastructure'


def apply_stablecoin_review(item, metrics, as_of):
    """Use filing-specific definitions; never carry reviewed values into another period."""
    periods = ('latestFiscalEnd', 'latestQuarterEnd', 'latestBalanceEnd')
    fields = {
        'revenue': 'revenue', 'operatingIncome': 'operatingIncome', 'netIncome': 'parentIncome',
        'operatingCashflow': 'ocf', 'capex': 'capex', 'capitalizedSoftware': 'software',
    }
    provenance = {key: value for key, value in (metrics.get('provenance') or {}).items() if key not in fields}
    if (not all(metrics.get(key) == item['periodEnd'] for key in periods)
            or metrics.get('companyFactsVerified') != 1
            or not item['filedAt'] <= as_of[:10] <= item['expiresAt']):
        unavailable = ('totalRevenue', 'quarterRevenueGrowth', 'quarterEarningsGrowth', 'revenueGrowth',
                       'operatingMargins', 'grossMargins', 'screeningQuarterGrowth', 'normalizedFreeCashflow',
                       'normalizedRevenue', 'freeCashflow', 'fcfYield', 'totalDebt', 'debtToEquity',
                       'arcPresaleCash', 'arcPresaleRevenue', 'stablecoinDeposits', 'stablecoinReserveAssets',
                       'quarterReserveIncome', 'quarterDistributionCosts', 'quarterRetainedRevenueMargin',
                       'trailingPE')
        return {**metrics, **dict.fromkeys(unavailable), 'researchNeedsRefresh': 1,
                'stablecoinReviewVerified': 0, 'provenance': provenance}

    evidence = item['stablecoin']
    annual, ytd, prior = (evidence[key] for key in ('annual', 'ytd', 'priorYtd'))
    quarter, balance, presale = (evidence[key] for key in ('quarter', 'balance', 'presale'))

    def ttm(key):
        return annual[key] + ytd[key] - prior[key]

    revenue, ocf, op, income = (ttm(key) for key in ('revenue', 'ocf', 'operatingIncome', 'parentIncome'))
    fcf = ocf - ttm('capex') - ttm('software')
    normalized_fcf = fcf - presale['ttmCashReceipts']
    market_cap = metrics.get('marketCap') or 0
    provenance.update({key: {
        'url': item['sources'][0], 'annualUrl': item['sources'][1], 'annualEnd': evidence['annualEnd'],
        'priorYtdEnd': evidence['priorYtdEnd'], 'end': item['periodEnd'],
        'filed': item['filedAt'], 'basis': 'TTM', 'value': ttm(field),
        'derived': 'FY + comparable YTD - prior YTD',
    } for key, field in fields.items()})
    return {
        **metrics, 'stablecoinReviewVerified': 1, 'researchNeedsRefresh': None,
        'totalRevenue': revenue, 'revenueGrowth': None, 'quarterEarningsGrowth': None,
        'quarterRevenueGrowth': quarter['revenue'] / quarter['priorRevenue'] - 1,
        'screeningQuarterGrowth': (quarter['revenue'] - presale['quarterRevenue']) / quarter['priorRevenue'] - 1,
        'quarterReserveIncome': quarter['reserveIncome'], 'quarterDistributionCosts': quarter['distributionCosts'],
        'quarterRetainedRevenueMargin': (quarter['revenue'] - quarter['distributionCosts']) / quarter['revenue'],
        'arcPresaleRevenue': presale['quarterRevenue'], 'arcPresaleCash': presale['ttmCashReceipts'],
        'netIncome': income, 'latestPeriodNetIncome': ytd['parentIncome'],
        'operatingIncome': op, 'ebitda': op, 'grossMargins': None, 'operatingMargins': op / revenue,
        'returnOnEquity': income / balance['equity'], 'totalEquity': balance['equity'],
        'totalCash': balance['cash'], 'totalDebt': balance['financingDebt'],
        'debtToEquity': balance['financingDebt'] / balance['equity'], 'operatingLeaseDebt': balance['operatingLease'],
        'stablecoinDeposits': balance['deposits'], 'stablecoinReserveAssets': balance['segregatedReserves'],
        'customerFundsChange': None, 'operatingCashflow': ocf, 'economicOperatingCashflow': ocf,
        'capex': ttm('capex'), 'capitalizedSoftware': ttm('software'), 'ownerCashflow': None,
        'freeCashflow': fcf, 'normalizedFreeCashflow': normalized_fcf,
        'normalizedRevenue': revenue - presale['quarterRevenue'],
        'fcfYield': normalized_fcf / market_cap if market_cap > 0 else None,
        'trailingPE': market_cap / income if market_cap > 0 and income > 0 else None,
        'fundamentalsBasis': 'TTM', 'financialFiledAt': item['filedAt'], 'provenance': provenance,
    }
