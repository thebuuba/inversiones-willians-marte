package com.inversioneswilliansmarte.app

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CreditCard
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material.icons.rounded.People
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.repeatOnLifecycle
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.inversioneswilliansmarte.app.data.IwmApiClient
import com.inversioneswilliansmarte.app.data.SessionManager
import com.inversioneswilliansmarte.app.ui.screens.CashScreen
import com.inversioneswilliansmarte.app.ui.screens.ClientDetailScreen
import com.inversioneswilliansmarte.app.ui.screens.ClientsScreen
import com.inversioneswilliansmarte.app.ui.screens.CollectionsScreen
import com.inversioneswilliansmarte.app.ui.screens.CollectorProfileScreen
import com.inversioneswilliansmarte.app.ui.screens.HomeScreen
import com.inversioneswilliansmarte.app.ui.screens.InvestorDetailScreen
import com.inversioneswilliansmarte.app.ui.screens.InvestorsScreen
import com.inversioneswilliansmarte.app.ui.screens.LoanDetailScreen
import com.inversioneswilliansmarte.app.ui.screens.LoansScreen
import com.inversioneswilliansmarte.app.ui.screens.LoginScreen
import com.inversioneswilliansmarte.app.ui.screens.MoreHubScreen
import com.inversioneswilliansmarte.app.ui.screens.PayrollScreen
import com.inversioneswilliansmarte.app.ui.screens.PortfolioDetailScreen
import com.inversioneswilliansmarte.app.ui.screens.PortfoliosScreen
import com.inversioneswilliansmarte.app.ui.screens.ReportsScreen
import com.inversioneswilliansmarte.app.ui.screens.RequestsScreen
import com.inversioneswilliansmarte.app.ui.screens.SettingsPrinterScreen
import com.inversioneswilliansmarte.app.ui.theme.IwmColors
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

object Routes {
    const val HOME = "home"
    const val CLIENTS = "clients"
    const val LOANS = "loans"
    const val PAYROLL = "payroll"
    const val MORE = "more"

    const val CLIENT_DETAIL = "client/{clientId}"
    const val LOAN_DETAIL = "loan/{loanId}"
    const val CASH = "cash"
    const val COLLECTIONS = "collections"
    const val PORTFOLIOS = "portfolios"
    const val PORTFOLIO_DETAIL = "portfolio/{portfolioId}"
    const val INVESTORS = "investors"
    const val INVESTOR_DETAIL = "investor/{investorId}"
    const val REQUESTS = "requests"
    const val REPORTS = "reports"
    const val SETTINGS_PRINTER = "settings_printer"
    const val COLLECTOR_PROFILE = "collector_profile"
}

private data class BottomTab(
    val route: String,
    val label: String,
    val icon: ImageVector,
)

private val adminTabs = listOf(
    BottomTab(Routes.HOME, "Inicio", Icons.Rounded.Home),
    BottomTab(Routes.CLIENTS, "Clientes", Icons.Rounded.People),
    BottomTab(Routes.LOANS, "Préstamos", Icons.Rounded.Payments),
    BottomTab(Routes.PAYROLL, "Nómina", Icons.Rounded.CreditCard),
    BottomTab(Routes.MORE, "Más", Icons.Rounded.GridView),
)

private val collectorTabs = listOf(
    BottomTab(Routes.HOME, "Mi Ruta", Icons.Rounded.Home),
    BottomTab(Routes.COLLECTIONS, "Cobranza", Icons.Rounded.Payments),
    BottomTab(Routes.CLIENTS, "Clientes", Icons.Rounded.People),
    BottomTab(Routes.LOANS, "Préstamos", Icons.Rounded.CreditCard),
    BottomTab(Routes.COLLECTOR_PROFILE, "Perfil", Icons.Rounded.GridView),
)

@Composable
fun IwmApp() {
    val context = LocalContext.current
    val session = remember { SessionManager(context) }
    val api = remember { IwmApiClient(session) }
    val scope = rememberCoroutineScope()
    var loggedIn by remember { mutableStateOf(session.isLoggedIn) }

    if (!loggedIn) {
        LoginScreen(
            api = api,
            onLoginSuccess = { loggedIn = true },
        )
        return
    }

    LaunchedEffect(loggedIn) {
        if (loggedIn) {
            api.syncProfile()
        }
    }

    val lifecycleOwner = LocalLifecycleOwner.current
    LaunchedEffect(loggedIn, lifecycleOwner) {
        if (!loggedIn) return@LaunchedEffect
        lifecycleOwner.lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (isActive) {
                api.pollSyncHead()
                delay(1_500L)
            }
        }
    }

    val currentUser by session.userFlow.collectAsState()
    val isCollector = (currentUser?.role ?: session.userRole)?.trim().equals("COLLECTOR", ignoreCase = true)
    val activeTabs = remember(currentUser, isCollector) {
        if (isCollector) {
            collectorTabs.filter { tab ->
                when (tab.route) {
                    Routes.COLLECTIONS -> session.can("collections.view")
                    Routes.CLIENTS -> session.can("clients.view")
                    Routes.LOANS -> session.can("loans.view")
                    else -> true
                }
            }
        } else {
            adminTabs.filter { tab ->
                when (tab.route) {
                    Routes.CLIENTS -> session.can("clients.view")
                    Routes.LOANS -> session.can("loans.view")
                    Routes.PAYROLL -> session.can("payroll.view")
                    else -> true
                }
            }
        }
    }
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route
    val showBottomBar = currentRoute in activeTabs.map { it.route }

    fun handleLogout() {
        scope.launch {
            runCatching { api.logout() }
            session.clearSession()
            loggedIn = false
        }
    }

    Scaffold(
        containerColor = IwmColors.Canvas,
        bottomBar = {
            if (showBottomBar) {
                Surface(
                    color = IwmColors.Card,
                    shadowElevation = 10.dp,
                    shape = RoundedCornerShape(topStart = 24.dp, topEnd = 24.dp),
                ) {
                    NavigationBar(
                        containerColor = IwmColors.Card,
                        tonalElevation = 0.dp,
                    ) {
                        activeTabs.forEach { tab ->
                            val selected = currentRoute == tab.route
                            NavigationBarItem(
                                selected = selected,
                                onClick = {
                                    navController.navigate(tab.route) {
                                        popUpTo(navController.graph.findStartDestination().id) {
                                            saveState = true
                                        }
                                        launchSingleTop = true
                                        restoreState = true
                                    }
                                },
                                icon = {
                                    Icon(
                                        imageVector = tab.icon,
                                        contentDescription = tab.label,
                                        modifier = Modifier.size(22.dp),
                                    )
                                },
                                label = {
                                    Text(
                                        text = tab.label,
                                        fontSize = 10.5.sp,
                                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                        maxLines = 1,
                                    )
                                },
                                colors = NavigationBarItemDefaults.colors(
                                    selectedIconColor = IwmColors.ActionForeground,
                                    selectedTextColor = IwmColors.BrandInk,
                                    indicatorColor = IwmColors.ActionPrimary,
                                    unselectedIconColor = IwmColors.TextMuted,
                                    unselectedTextColor = IwmColors.TextMuted,
                                ),
                            )
                        }
                    }
                }
            }
        },
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            NavHost(
                navController = navController,
                startDestination = Routes.HOME,
            ) {
                composable(Routes.HOME) {
                    HomeScreen(
                        api = api,
                        onOpenLoan = { loanId -> navController.navigate("loan/$loanId") },
                        onOpenCash = { navController.navigate(Routes.CASH) },
                        onOpenInvestors = { navController.navigate(Routes.INVESTORS) },
                        onOpenPayroll = { navController.navigate(Routes.PAYROLL) },
                        onOpenCollections = { navController.navigate(Routes.COLLECTIONS) },
                        onOpenPrinterSettings = { navController.navigate(Routes.SETTINGS_PRINTER) },
                    )
                }

                composable(Routes.CLIENTS) {
                    ClientsScreen(
                        api = api,
                        onOpenClient = { clientId -> navController.navigate("client/$clientId") },
                    )
                }

                composable(
                    route = Routes.CLIENT_DETAIL,
                    arguments = listOf(navArgument("clientId") { type = NavType.IntType }),
                ) { entry ->
                    val clientId = entry.arguments?.getInt("clientId") ?: 0
                    ClientDetailScreen(
                        api = api,
                        clientId = clientId,
                        onBack = { navController.popBackStack() },
                        onOpenLoan = { loanId -> navController.navigate("loan/$loanId") },
                    )
                }

                composable(Routes.LOANS) {
                    LoansScreen(
                        api = api,
                        onOpenLoan = { loanId -> navController.navigate("loan/$loanId") },
                    )
                }

                composable(
                    route = Routes.LOAN_DETAIL,
                    arguments = listOf(navArgument("loanId") { type = NavType.StringType }),
                ) { entry ->
                    val loanId = entry.arguments?.getString("loanId").orEmpty()
                    LoanDetailScreen(
                        api = api,
                        loanId = loanId,
                        onBack = { navController.popBackStack() },
                        onOpenClient = { clientId -> navController.navigate("client/$clientId") },
                        onOpenPrinterSettings = { navController.navigate(Routes.SETTINGS_PRINTER) },
                    )
                }

                composable(Routes.PAYROLL) {
                    PayrollScreen(
                        api = api,
                        onOpenClient = { clientId -> navController.navigate("client/$clientId") },
                        onOpenLoan = { loanId -> navController.navigate("loan/$loanId") },
                        onOpenPrinterSettings = { navController.navigate(Routes.SETTINGS_PRINTER) },
                    )
                }

                composable(Routes.MORE) {
                    MoreHubScreen(
                        api = api,
                        onNavigate = { route -> navController.navigate(route) },
                        onLogout = ::handleLogout,
                    )
                }

                composable(Routes.CASH) {
                    CashScreen(
                        api = api,
                        onBack = { navController.popBackStack() },
                        onOpenPrinterSettings = { navController.navigate(Routes.SETTINGS_PRINTER) },
                    )
                }

                composable(Routes.COLLECTIONS) {
                    CollectionsScreen(
                        api = api,
                        onBack = { if (!isCollector) navController.popBackStack() },
                        onOpenLoan = { loanId -> navController.navigate("loan/$loanId") },
                        onOpenClient = { clientId -> navController.navigate("client/$clientId") },
                        isCollector = isCollector,
                    )
                }

                composable(Routes.COLLECTOR_PROFILE) {
                    CollectorProfileScreen(
                        api = api,
                        onOpenRequests = { navController.navigate(Routes.REQUESTS) },
                        onOpenPrinterSettings = { navController.navigate(Routes.SETTINGS_PRINTER) },
                        onNavigate = { route -> navController.navigate(route) },
                        onLogout = ::handleLogout,
                    )
                }

                composable(Routes.PORTFOLIOS) {
                    PortfoliosScreen(
                        api = api,
                        onBack = { navController.popBackStack() },
                        onOpenPortfolio = { portfolioId -> navController.navigate("portfolio/$portfolioId") },
                    )
                }

                composable(
                    route = Routes.PORTFOLIO_DETAIL,
                    arguments = listOf(navArgument("portfolioId") { type = NavType.StringType }),
                ) { entry ->
                    val portfolioId = entry.arguments?.getString("portfolioId").orEmpty()
                    PortfolioDetailScreen(
                        api = api,
                        portfolioId = portfolioId,
                        onBack = { navController.popBackStack() },
                        onOpenLoan = { loanId -> navController.navigate("loan/$loanId") },
                        onOpenClient = { clientId -> navController.navigate("client/$clientId") },
                    )
                }

                composable(Routes.INVESTORS) {
                    InvestorsScreen(
                        api = api,
                        onBack = { navController.popBackStack() },
                        onOpenInvestor = { investorId -> navController.navigate("investor/$investorId") },
                    )
                }

                composable(
                    route = Routes.INVESTOR_DETAIL,
                    arguments = listOf(navArgument("investorId") { type = NavType.StringType }),
                ) { entry ->
                    val investorId = entry.arguments?.getString("investorId").orEmpty()
                    InvestorDetailScreen(
                        api = api,
                        investorId = investorId,
                        onBack = { navController.popBackStack() },
                    )
                }

                composable(Routes.REQUESTS) {
                    RequestsScreen(
                        api = api,
                        onBack = { navController.popBackStack() },
                    )
                }

                composable(Routes.REPORTS) {
                    ReportsScreen(
                        api = api,
                        onBack = { navController.popBackStack() },
                    )
                }

                composable(Routes.SETTINGS_PRINTER) {
                    SettingsPrinterScreen(
                        api = api,
                        onBack = { navController.popBackStack() },
                        onLogout = ::handleLogout,
                    )
                }
            }
        }
    }
}
