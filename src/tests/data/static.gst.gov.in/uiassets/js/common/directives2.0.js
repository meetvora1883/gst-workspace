/*jslint browser: true, sloppy:true, nomen: true, node: true, bitwise: true, regexp: true*/
/*global $, jQuery, angular, myApp, regex, transctrl, accessctrl, translationSrv, RouteProviderConfig, moment, WebSocket, Uint8Array, FileReader, MediaStreamTrack, console, getComputedStyle, FormData*/

"use strict";
if (!myApp) {
    var myApp = angular.module("myApp", ['ngRoute', 'LocalStorageModule', 'ngProgress']);
    var RouteProviderConfig = function($routeProvider, $locationProvider) {

    }
}
myApp.controller("alertCtrl", ["$scope", "$rootScope", "$timeout", "NgTableParams", "ajax", "$window", "ngTableEventsChannel", function($scope, $rootScope, $timeout, NgTableParams, ajax, $window, ngTableEventsChannel) {

    $scope.alert = {};
    $scope.onLoad = function() {
        ajax.post("/services2/auth/web/alerts/count", {}).then(function(response) {
            if (response) {
                $scope.alert.info = response;
            }
        });
    };

    $scope.markAsRead = function(alertID) {

        $scope.request = {};
        $scope.array = [];
        $scope.array.push(alertID);
        $scope.request = {
            "alertId": $scope.array,
            "read": "Y"
        }

        ajax.post("/services2/auth/web/alerts/update", $scope.request).then(function(response) {
            console.log(response);
            $window.location.href = "/services/auth/viewallalerts";
        }, function(err) {
            console.log(err);
            $window.location.href = "/services/auth/viewallalerts";
        });
    }



    $scope.listOfAlertsToUpdate = [];

    function clear() {
        $scope.listOfAlertsToUpdate.length = 0;
    }

    $scope.showAllAlerts = function() {
        //var pagesChangedEvent = _.partial(updateEvent);
        ngTableEventsChannel.onPagesChanged(function updateEvent() {

            clear();
            $scope.alert.index = ($scope.alertsTable.page() - 1) * $scope.alertsTable.count();
            for (var i = $scope.alert.index; i < (($scope.alert.index + $scope.alertsTable.count()) > $scope.alert.allAlerts.alerts.length ? $scope.alert.allAlerts.alerts.length : ($scope.alert.index + $scope.alertsTable.count())); i++) {

                if ($scope.alert.allAlerts.alerts[i].isRead !== "Y") {
                    $scope.listOfAlertsToUpdate.push($scope.alert.allAlerts.alerts[i].alertId);
                }
            }
            console.log($scope.listOfAlertsToUpdate);
            $scope.request = {
                "alertId": $scope.listOfAlertsToUpdate,
                "read": "Y"
            }

            ajax.post("/services2/auth/web/alerts/update", $scope.request).then(function(response) {
                console.log(response);
            }, function(err) {});
        }, $scope);

        ajax.post("/services2/auth/web/alerts/all", {}).then(function(response) {
            if (response) {
                $scope.alert.allAlerts = response;
            }

            if ($scope.alert.allAlerts && $scope.alert.allAlerts.alerts.length > 0) {

                $scope.alertsTable = new NgTableParams({
                    page: 1,
                    count: 5,
                    sorting: {
                        alertId: 'desc'
                    }
                }, {
                    counts: [],
                    dataset: $scope.alert.allAlerts.alerts

                });
            }
        });
    }
}]).controller("footerCtrl", ["$scope", "$rootScope", function($scope, $rootScope) {
    $rootScope.$on("udata", function(event, mass) {
        if (mass && mass.udata) {
            $scope.udata = mass.udata;
            $scope.expanded = true;
        }
    });
    $scope.expanded = false;
    $scope.servers = $().getConstant('servers');
    $scope.fexpand = function() {
        $scope.expanded = !$scope.expanded;
    };
    const year = new Date().getFullYear();
    const month = new Date().getMonth() + 1;
    $scope.FY = month > 3 ? `${year}-${(year + 1).toString().slice(2,4)}` : `${year - 1}-${year.toString().slice(2,4)}`;

}]).controller("headerCtrl", ["$scope", "ajax", "$timeout", "shareData", "$rootScope", "$route", "utilFunctions", "$compile", "cache", "$location", "FormSubmitter", function($scope, ajax, $timeout, shareData, $rootScope, $route, utilFunctions, $compile, cache, $location, FormSubmitter) {
    $scope.udata = undefined;
    $scope.servers = $().getServers();
    //adding for masking cr17153

    // IMS link enable and disble with live date
    var today = new Date();
    var dd = String(today.getDate()).padStart(2, "0");
    var mm = String(today.getMonth() + 1).padStart(2, "0");
    var yyyy = today.getFullYear();
    $scope.todayDate = yyyy + "-" + mm + "-" + dd;
    let d1 = new Date($scope.todayDate).getTime();
    let d2 = new Date($scope.servers.IMSDASH_LIVE_DT).getTime();
    if ((d1 >= d2) || ($scope.servers.IMS_TEST == 'Y')) {
        $scope.imsLinkEnable = true;
    } else {
        $scope.imsLinkEnable = false;
    }

    if ($().getConstant('COMP_REPORT_FLAG')) {
        $scope.compFlag = $().getConstant('COMP_REPORT_FLAG');
    };
    $scope.showPostPP = function() {
        localStorage.setItem("isPostPP", "Y");
    }
    $scope.ucall = function() {
        ajax.get("/services/api/ustatus").then(function(resp) {
            if (resp && Object.keys(resp).length > 0) {
                $scope.udata = resp;
                $scope.pwdExpired = sessionStorage.getItem("pwdExpired");
                if ($scope.pwdExpired === "Y") {
                    $scope.hidemenu = false;
                    $scope.udata = undefined;
                }
                shareData.udata = $scope.udata;
                $scope.validSP = false;
                // CR 29179A Changes Start - Taxpayer Eligibilty Validation for accessing specified premises
                if ($scope.udata && $scope.udata.role && $scope.udata.role == "panLogin") {
                    if ($scope.udata.trnTaxPyrType && ($scope.udata.trnTaxPyrType == "TP" || $scope.udata.trnTaxPyrType == "NT")) {
                        if ($scope.udata.trnLiabCd && $scope.udata.trnLiabCd != null) {
                            $scope.validSP = false;
                        } else {
                            $scope.validSP = true;
                        }
                    }
                    $rootScope.$emit("validSP", {
                        "validSP": $scope.validSP
                    });
                }
                // CR 29179A Changes End				
                /* CR#18614 and CR#20221 code changes start*/
                var bankTpTypes = ['TP', 'UN']; //CR-29095 removed 'O', 'NR' as updating bank account details should not be shown to NRTP/OIDAR Taxpayers
                var __compTypTaxpayer = $scope.udata.regType == "CO" && $scope.udata.appStatus == "A";



                var __bnkNotAddTaxpayer = shareData.udata.bnkStat == "N" && $scope.udata.appStatus == "A" && $scope.udata.role == "login" && bankTpTypes.indexOf($scope.udata.utype) > -1;
                if (__compTypTaxpayer || __bnkNotAddTaxpayer) {
                    var _triggerUdata = (__compTypTaxpayer && __bnkNotAddTaxpayer) ? "triggerUdataInBnk" : __compTypTaxpayer ? "triggerUdataInComp" : "triggerUdataInBnk";
                    if (__compTypTaxpayer) {
                        __validateCompTP(_triggerUdata);
                    }
                    if (__bnkNotAddTaxpayer) { /* CR#20221 if condition */
                        __validateBankTP(_triggerUdata)
                    }
                } else {
                    $rootScope.$emit("udata", {
                        "udata": $scope.udata
                    });
                }
                /* CR#18614 and CR#20221 code changes end*/
                if (shareData.udata.ASBS_STATE_CD) {
                    $scope.getStatelist();
                }
                if ($scope.udata.appStatus == "C") {
                    ajax.get("/services/api/taxpayer/CancellationStatus").then(function(resp) {
                        if (resp && Object.keys(resp).length > 0) {
                            $scope.udatasp = resp;
                            shareData.udatasp = $scope.udatasp;
                            $rootScope.$emit("udatasp", {
                                "udatasp": $scope.udatasp
                            });
                        }
                    });
                }
            }
        });

    }
    //einvoice login flag
    console.log("Login flag from einvoice is :", $().getConstant('flag'));
    $scope.hidemenu = false;
    console.log("value of hidemenu outside if is :", $scope.hidemenu);
    if ($().getConstant('flag')) {
        $scope.einvflag = $().getConstant('flag');
        if ($scope.einvflag == "einvoice") {
            $scope.hidemenu = true;
            console.log("value of hidemenu inside if is :", $scope.hidemenu);
        }
        console.log("Login flag from einvoice inside if is :", $scope.einvflag);
    }
    //To enable Einvoice
    if ($scope.servers['ENABLE_EINVOICE_DASHBOARD'] == "True") {
        console.log("Value of Enable Einv dashboard is :" + $scope.servers['ENABLE_EINVOICE_DASHBOARD']);
        $scope.enableEinv = true;
        // console.log("enableEinv"+enableEinv);
    } else {
        console.log("Value of Enable Einv dashboard is :" + $scope.servers['ENABLE_EINVOICE_DASHBOARD']);
        $scope.enableEinv = false;
        // console.log("enableEinv"+enableEinv);
    }

    /* CR#18614 code change start */
    var __validateCompTP = function(triggerUdata) {
        var payload = {
            "gstin": $scope.udata.gstin,
        };
        ajax.get('/services/auth/api/comp/validatecomp', payload).then(function(resp) {
            if (resp && Object.keys(resp).length > 0 && !resp.error) {
                $scope.compsp = resp;
                $scope.compsp.PAN = $scope.udata.gstin.substr(2, 10);
                $rootScope.$emit("compsp", {
                    "compsp": $scope.compsp
                });
                if ($scope.compsp && $scope.compsp.thresholdLimAATO == "exceeded") {
                    if ($(".maskBank").length == 1) {
                        $(".maskBank").remove();
                    }
                    //$("#main").prepend("<div class='maskComp' style='position:absolute;width:100%;height:100%;cursor:pointer'></div>");
                    //	$(".nav.navbar-nav").css({
                    //	"position": "relative",
                    //	"z-index": "-1"
                    //});
                    //$scope.disableMenuShowTT();
                    triggerPopup("maskComp");
                }
            }
            if (triggerUdata == "triggerUdataInComp") {
                $rootScope.$emit("udata", {
                    "udata": $scope.udata
                });
            }
        });
    };
    var triggerPopup = function(showPP) {
        $("." + showPP).click(function(e) {
            if (showPP == "maskComp") {
                $scope.EnableCmpUsrPP();
            } else if (showPP == "maskBank") {
                $scope.popupMsg();
            }
        });
    }
    $scope.disableMenuShowTT = function(toggleMsg) {
        /* CR#22679 code changes start*/
        if ($scope.bankrsp && $scope.bankrsp.bankTimeEx == 'Y') {
            $scope.enableServices = true;
        }
        /* CR#22679 code changes stop*/
        $scope.udata.disableMenu = true;
        var disableIds = ['myPrflDis', 'emblemDis', 'emblemTitDis', 'siteDis'];
        $('.menuList[data-toggle="tooltip"]').tooltip({
            title: toggleMsg ? toggleMsg : "",
            html: true,
        });
        /* CR#22679 code changes start */
        $('.smenu li[data-toggle="tooltip"]').tooltip({
            title: toggleMsg ? toggleMsg : "",
            html: true,
        });
        $('.smenu li.has-sub ul .isubmenu .leg .post[data-toggle="tooltip"]').tooltip({
            title: toggleMsg ? toggleMsg : "",
            html: true,
        });
        /* CR#22679 code changes stop */
        $('.breadcrumb').children('li').addClass('disabled');
        /* CR#22679 code changes start */
        $('.breadcrumb').tooltip({
            title: toggleMsg ? toggleMsg : "",
            html: true,
        });
        /* CR#22679 code changes stop */
        $('.breadcrumb li a').css({
            'cursor': 'not-allowed',
            'text-decoration': 'none'
        });
        for (var i = 0; i < disableIds.length; i++) {
            var elementId = document.getElementById(disableIds[i]);
            if (elementId) {
                elementId.setAttribute('oncontextmenu', 'return false');
            }
        }
    };
    /* CR#18614 code changes end*/
    /* CR#20221 code changes start*/
    var __validateBankTP = function(triggerUdata) {
        var bankPayload = {
            "appStatus": $scope.udata.appStatus,
            "bnkStatus": $scope.udata.bnkStat
        };
        ajax.get('/services/auth/api/bankpop', bankPayload).then(function(resp) {
            if (resp && Object.keys(resp).length > 0 && !resp.error) {
                $scope.bankrsp = resp;
                $rootScope.$emit("bankrsp", {
                    "bankrsp": $scope.bankrsp
                });
            }
            if (triggerUdata == "triggerUdataInBnk") {
                $rootScope.$emit("udata", {
                    "udata": $scope.udata
                });
            }
        });
    };
    $scope.clearPostPP = function() {
        if (localStorage.getItem("isPostPP") != null) {
            localStorage.removeItem("isPostPP");
        }
    }
    $scope.popupMsg = function() {
        if (shareData.udata.bnkStat == 'N') {
            var isPopup = document.getElementById("confirmDlg");
            if (isPopup) {
                return;
            }
            var idtype = "GSTIN";
            if (shareData.udata.utype == 'TR') {
                idtype = "Temporary ID";
            }
            var errMsg, submsg;
            errMsg = "Since you have crossed the time period to add the Bank Account Details. GSTIN Registration may be cancelled if such details are not filled at the earliest.";
            submsg = "Please add immediately to proceed further on the GST portal.";
            var conf = utilFunctions.createDialogue({
                "type": "fileamendment",
                "message": errMsg,
                "submsg": submsg,
                "title": "Dear Taxpayer,",
                "callback": "amendmentCall()",
                "ok_btn_title": "FILE AMENDMENT"
            });
            $('body').append($compile(conf)($scope));
            $("#confirmDlg").modal({
                show: true,
                backdrop: 'static'
            });
        }
    };
    $scope.amendmentCall = function() {
        $scope.servers = $().getConstant('servers');
        switch (shareData.udata.utype) {
            case 'TP':
                $scope.amnURL = $scope.servers.GST_REGISTRATION_R1_URL + '/registration/auth/amend/noncore/business';
                break;
            case 'NREX':
            case 'NR':
            case 'TD':
            case 'TS':
            case 'O':
                $scope.amnURL = $scope.servers.GST_REGISTRATION_R1_URL + '/registration/auth/comnamend/noncore/basicdtls';
                break;
            case 'TR':
                $scope.amnURL = $scope.servers.GST_REGISTRATION_R1_URL + '/registration/auth/comnamend/noncore/bank';
                break;
        }
        FormSubmitter.submit($scope.amnURL, "POST", {
            'amendFlag': 'Y'
        });
    }
    /* CR#20221 code changes end*/
    /* CR#18614 code changes start*/
    $scope.EnableCmpUsrPP = function() {
        var isthresholdLimit = $scope.compsp && ($scope.compsp.thresholdLimAATO == "lessTen" || $scope.compsp.thresholdLimAATO == "lessFive" || $scope.compsp.thresholdLimAATO == "exceeded");
        var isPopup = document.getElementById("compWdDlg");
        if (!$scope.compsp || !isthresholdLimit || isPopup) {
            return;
        }
        var compMsg, QntLimit;
        QntLimit = $scope.compsp.thresholdLimAATO == "lessTen" ? "10" : "5";
        var currency = $scope.compsp.turnOverAmount.toLocaleString('en-IN', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
        if ($scope.compsp.thresholdLimAATO == "lessTen" || $scope.compsp.thresholdLimAATO == "lessFive") {
            compMsg = "The Annual Aggregate Turnover for the Financial Year " + $scope.compsp.fy + " under the PAN (" + $scope.compsp.PAN + ") is " + QntLimit + " lakhs less the quantum specified. The Annual Aggregate Turnover under the PAN (" + $scope.compsp.PAN + ") is Rs." + currency + ". Kindly opt out of composition Levy if you expect the Annual Aggregate Turnover under the PAN to exceed the Quantum Specified.";
        } else if ($scope.compsp.thresholdLimAATO == "exceeded") {
            compMsg = "The Annual Aggregate Turnover for the Financial Year " + $scope.compsp.fy + " under the PAN (" + $scope.compsp.PAN + ") has already exceeded the quantum specified Kindly opt out of composition Levy.";
        }
        var conf = utilFunctions.createDialogue({
            "type": "compWithDraw",
            "message": compMsg,
            "callback": "withdrawComp()",
        });
        $('body').append($compile(conf)($scope));
        $("#compWdDlg").modal({
            show: true,
            backdrop: 'static'
        });
    };
    $scope.withdrawComp = function() {
        $("#compWdDlg").modal('hide');
        if ($scope.compsp.thresholdLimAATO == "exceeded") {
            FormSubmitter.submit($scope.servers.GST_REGISTRATION_R1_URL + "/registration/auth/wtdrwcomp", "POST", {
                "fy": $scope.compsp.fy,
                "thresholdLimAATO": $scope.compsp.thresholdLimAATO,
                "turnOverAmount": $scope.compsp.turnOverAmount,
                "isCompLogin": "Y"
            });
        }
    };
    /* CR#18614 code change end */
    $rootScope.$on('$routeChangeSuccess', function(event, current) {
        if ($route.current && $route.current.$$route && $route.current.$$route.nostatus) {
            if ($route.current.$$route.nostatus === true) {
                return;
            } else {
                $scope.ucall();
            }
        } else {
            $scope.ucall();
        }
    });
    $scope.redirectFn = function() {
        window.location.href = $scope.servers['GST_SERVICES_R1_URL'] + "/services/auth/dashboard";
    }


    $scope.getStatelist = function() {
        if (shareData.udata.stcd) {
            if (shareData.udata.ASBS_STATE_CD) {
                var stateCode = shareData.udata.stcd;
                var stlist = shareData.udata.ASBS_STATE_CD;
                $scope.msmeStateCodesList = stlist.split(',');
                if ($scope.msmeStateCodesList.length > 0) {
                    for (var i = 0; i < $scope.msmeStateCodesList.length; i++) {
                        if (stateCode == $scope.msmeStateCodesList[i]) {
                            $scope.showLink = true;
                            //console.log($scope.showLink);
                        }
                    }
                }
            }
        }
    }


    $scope.msmeSoftwarePopup = function() {

        var conf = utilFunctions.createDialogue({
            "type": "Warning",
            "title": "Accounting And Billing Software Services",
            "message": "The download functionality is available to the Micro, Small and Medium Enterprises (MSMEs) having turnover less than 1.5 crores. Do you have turnover less than 1.5 crore?",
            "callback": "showSoftwareDetails()",
            "ok_btn_title": "Yes",
            "cancel_btn_title": "No",
            "cancelcallback": "destroyModal"
        });
        $('body').append($compile(conf)($scope));
        $("#confirmDlg").modal('show');

    }
    /* Optin for Quarterly Return link CR- 18145 */
    $scope.manageProfile = function() {
        window.location.href = $scope.servers['GST_RETURNS_R1_URL'] + "/returns/auth/managertnprofile";
    }
    $scope.smtwarningPopup = function() {

        var conf = utilFunctions.createDialogue({
            "type": "Warning",
            "title": "Warning",
            "message": "Link is not available for Suspended /Cancelled taxpayer",
            "callback": "destroyModal",
            "ok_btn_title": "OK",
            "cancel_btn_title": "Cancel",
            "cancelcallback": "destroyModal"
        });
        $('body').append($compile(conf)($scope));
        $("#confirmDlg").modal('show');

    }
    $scope.warningsvdpopup = function() {

        var conf = utilFunctions.createDialogue({
            "type": "Warning",
            "title": "Warning",
            "message": "You cannot file Core Amendment Application since your GSTIN is suspended.",
            "callback": "destroyModal",
            "ok_btn_title": "OK",
            "cancel_btn_title": "Cancel",
            "cancelcallback": "destroyModal"
        });
        $('body').append($compile(conf)($scope));
        $("#confirmDlg").modal('show');

    }
    $scope.showSoftwareDetails = function() {
        window.location.href = $scope.servers['GST_SERVICES_R1_URL'] + "/services/auth/msmeSoftware";
    }

    $scope.destroyModal = function() {
        utilFunctions._destroyDialogue();
        $(".modal-backdrop").remove();
        $("body").removeClass("modal-open");
        $("body").css("padding-right", "0");
    };
    $scope.getPdf = function(type) {
        var url;
        if (type == 1) {
            url = $scope.servers['GST_TUTORIAL_R1_URL'] + "/offlineutilities/returns/NewGSTReturn_Normal.pdf";
            window.open(url, '_blank')
        } else if (type == 2) {
            url = $scope.servers['GST_TUTORIAL_R1_URL'] + "/offlineutilities/returns/NewGSTReturn_Sahaj.pdf";
            window.open(url, '_blank')
        } else if (type == 3) {
            url = $scope.servers['GST_TUTORIAL_R1_URL'] + "/offlineutilities/returns/NewGSTReturn_Sugam.pdf";
            window.open(url, '_blank')
        }
    }

    angular.element(document).ready(function() {
        if (!$scope.udata) {
            $scope.ucall();
        }
    });

}]).controller("sitemapctrl", function($scope, $rootScope, shareData) {
    $scope.servers = $().getServers();
    $rootScope.$on("udata", function(event, mass) {
        if (mass && mass.udata) {
            $scope.udata = mass.udata;
        }
    });
    $rootScope.$on("udatasp", function(event, mass) {
        if (mass && mass.udatasp) {
            $scope.udatasp = mass.udatasp;
        }
    });
    // CR 29179A Changes Start - Taxpayer Eligibilty Validation for accessing specified premises
    $rootScope.$on("validSP", function(event, mass) {
        if (mass && mass.validSP) {
            $scope.validSP = mass.validSP;
        } else {
            $scope.validSP = false;
        }
    });
    // CR 29179A Changes End
}).controller("gstpdashboardctrl", function($scope, $rootScope) {
    $rootScope.$on("udata", function(event, mass) {
        if (mass && mass.udata) {
            $scope.udata = angular.copy(mass.udata);
        }
    });
});
RouteProviderConfig.$inject = ['$routeProvider', '$locationProvider'];
myApp.config(RouteProviderConfig);

myApp.config(['$httpProvider', '$compileProvider', 'localStorageServiceProvider', function($httpProvider, $compileProvider, localStorageServiceProvider) {
    $httpProvider.interceptors.push('httpTimeout');
    $httpProvider.interceptors.push('httpInterceptor');
    $compileProvider.debugInfoEnabled(false);
    localStorageServiceProvider.setPrefix('ls');
}]);
/***** env setup****/
myApp.provider('envService', function() {
    this.environment = 'development';
    this.set = function(environment) {
        this.environment = environment;
    };

    this.get = function() {
        return this.environment;
    };

    this.is = function(environment) {
        return (environment === this.environment);
    };
    this.$get = function() {
        return this;
    };
});
myApp.config(["envServiceProvider", function(envServiceProvider) {
    envServiceProvider.set('development');
}]);
myApp.config(["$provide", "$logProvider", "envServiceProvider", function($provide, $logProvider, envServiceProvider) {

    $provide.decorator('$http', ["$delegate", "$q", function($delegate, $q) {
        var pendingRequests = {},
            $http = $delegate,
            $duplicateRequestsFilter;

        function hash(str) {
            var h = 0,
                strlen = str.length,
                i, n;
            if (strlen === 0) {
                return h;
            }
            for (i = 0; i < strlen; i = i + 1) {
                n = str.charCodeAt(i);
                h = ((h << 5) - h) + n;
                h = h & h;
            }
            return h >>> 0;
        }

        function getRequestIdentifier(config) {
            var str = config.method + config.url;
            if (config.params && typeof config.params === 'object') {
                str += angular.toJson(config.params);
            }
            if (config.data && typeof config.data === 'object') {
                str += angular.toJson(config.data);
            }
            return hash(str);
        }

        $duplicateRequestsFilter = function(config) {

            //Ignore for this request?
            if (config.ignoreDuplicateRequest) {
                return $http(config);
            }

            //Get unique request identifier
            var identifier = getRequestIdentifier(config);

            //Check if such a request is pending already
            if (pendingRequests[identifier]) {
                if (config.rejectDuplicateRequest) {
                    return $q.reject({
                        data: '',
                        headers: {},
                        status: config.rejectDuplicateStatusCode || 400,
                        config: config
                    });
                }
                return pendingRequests[identifier];
            }

            //Create promise using $http and make sure it's reset when resolved
            pendingRequests[identifier] = $http(config)['finally'](function() {
                delete pendingRequests[identifier];
            });

            //Return promise
            return pendingRequests[identifier];
        };

        //Map rest of methods
        Object.keys($http).filter(function(key) {
            return (typeof $http[key] === 'function');
        }).forEach(function(key) {
            $duplicateRequestsFilter[key] = $http[key];
        });

        //Return it
        return $duplicateRequestsFilter;
    }]);

    if (envServiceProvider.get() === 'production') {
        $logProvider.debugEnabled(false);
    }

    if (envServiceProvider.get() === 'development') {
        $logProvider.debugEnabled(true);
    }

    $provide.decorator('$log', ["$delegate", function($delegate) {
        var debugFn = $delegate.debug,
            warnFn = $delegate.warn,
            errFn = $delegate.error,
            infoFn = $delegate.info,
            logFn = $delegate.log,
            supplant = function(template, values, pattern) {
                pattern = pattern || /\{([^\{\}]*)\}/g;
                return template.replace(pattern, function(a, b) {
                    var p = b.split('.'),
                        r = values,
                        s;
                    try {
                        for (s in p) {
                            if (p.hasOwnProperty(s)) {
                                r = r[p[s]];
                            }
                        }
                    } catch (e) {
                        r = e;
                    }
                    return (typeof r === 'string' || typeof r === 'number') ? r : a;
                });
            };

        $delegate.debug = function() {
            var args = [].slice.call(arguments),
                now = moment().format('DD-MM-YYYY hh:mm:ss A');
            if (typeof args[0] === 'object') {
                args[1] = now;
            } else {
                args[0] = supplant("{0} - {1}", [now, args[0]]);
            }
            if ($logProvider.debugEnabled()) {
                debugFn.apply(null, args);
            }
        };
        $delegate.warn = function() {
            var args = [].slice.call(arguments),
                now = moment().format('DD-MM-YYYY hh:mm:ss A');
            if (typeof args[0] === 'object') {
                args[1] = now;
            } else {
                args[0] = supplant("{0} - {1}", [now, args[0]]);
            }
            if ($logProvider.debugEnabled()) {
                warnFn.apply(null, args);
            }
        };
        $delegate.error = function() {
            var args = [].slice.call(arguments),
                now = moment().format('DD-MM-YYYY hh:mm:ss A');
            if (typeof args[0] === 'object') {
                args[1] = now;
            } else {
                args[0] = supplant("{0} - {1}", [now, args[0]]);
            }
            if ($logProvider.debugEnabled()) {
                errFn.apply(null, args);
            }
        };
        $delegate.log = function() {
            var args = [].slice.call(arguments),
                now = moment().format('DD-MM-YYYY hh:mm:ss A');
            if (typeof args[0] === 'object') {
                args[1] = now;
            } else {
                args[0] = supplant("{0} - {1}", [now, args[0]]);
            }
            if ($logProvider.debugEnabled()) {
                logFn.apply(null, args);
            }
        };
        $delegate.info = function() {
            var args = [].slice.call(arguments),
                now = moment().format('DD-MM-YYYY hh:mm:ss A');
            if (typeof args[0] === 'object') {
                args[1] = now;
            } else {
                args[0] = supplant("{0} - {1}", [now, args[0]]);
            }
            if ($logProvider.debugEnabled()) {
                infoFn.apply(null, args);
            }
        };
        return $delegate;
    }]);
}]);

myApp.factory("shareData", function() {
    return {};
});

myApp.service('cache', ['localStorageService', function(localStorageService) {
    if (document.all && !window.localStorage) {
        window.localStorage = {};
        window.localStorage.removeItem = function() {};
    }

    //this.ttl = 3 * 60 * 60; // 3 hours by default
    this.ttl = $().getConstant("LCACHE_MIN_TIME");
    this.set = function(key, value, expire) {
        try {
            localStorageService.set(key, {
                data: value,
                timestamp: new Date().getTime(),
                ttl: (expire || this.ttl) * 1000
            });
        } catch (err) {
            console.log("Cache Quota exceeded");
        }

    };
    this.get = function(key) {
        var item = localStorageService.get(key);
        if (item === null || item === undefined) {
            return [];
        }
        if (item) {
            if (Object.keys(item).length < 3) {
                return [];
            }
            if (new Date().getTime() > (item.timestamp + item.ttl)) {
                localStorageService.remove(key);
                return [];
            }
            return item.data;
        }
        return [];
    };
    this.remove = function(key) {
        localStorageService.remove(key);
    };
    this.removeExpired = function() {
        $.map(localStorageService.keys(), function(key) {
            key = localStorageService.get(key);
            if (key != null && (new Date().getTime() > (key.timestamp + key.ttl))) {
                localStorageService.remove(key);
            }
        });
    };
    this.clearAll = function() {
        localStorageService.clearAll();
    };
}]);

myApp.service("validations", function() {
    this.formats = {
        tmpgstin: /^[a-zA-Z0-9]{6,25}$/,
        pan: /^[a-zA-Z]{5}[0-9]{4}[a-zA-Z]{1}$/,
        tan: /^[a-zA-Z]{4}[0-9]{5}[a-zA-Z]{1}$/,
        mobile: /^[1-9]{1}[0-9]{9}$/,
        tlphno: /^[1-9]{1}[0-9]{9}$/,
        //        email: /^[a-zA-Z0-9._]+@[a-z]+\.[a-z.]{2,5}$/,
        email: /^[a-zA-Z0-9!#$%&'*+\/=?^_`{|}~-]+(?:\.[a-zA-Z0-9!#$%&'*+\/=?^_`{|}~-]+)*@(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?$/,
        inum: /^[a-zA-Z0-9\/\-]*$/,
        captcha: /^([0-9]){6}$/,
        passport: /^[A-PR-WYa-pr-wy][1-9]\d\s?\d{4}[1-9]$/,
        piocard: /^[pP]\d{7}$/,
        gstin: /[0-9]{2}[a-zA-Z]{5}[0-9]{4}[a-zA-Z]{1}[1-9A-Za-z]{1}[Zz1-9A-Ja-j]{1}[0-9a-zA-Z]{1}/,
        nrid: /[0-9]{4}[a-zA-Z]{3}[0-9]{5}[N][R][0-9a-zA-Z]{1}/,
        provisional: /[0-9]{2}[a-zA-Z]{5}[0-9]{4}[a-zA-Z]{1}[1-9A-Za-z]{1}[Z]{1}[0-9a-zA-Z]{1}/ | /^[0-9]{4}[A][R][0-9]{7}[Z]{1}[0-9]{1}/ | /^[0-9]{2}[a-zA-Z]{4}[0-9]{5}[a-zA-Z]{1}[0-9]{1}[Z]{1}[0-9]{1}/ | /^[0-9]{4}[a-zA-Z]{3}[0-9]{5}[0-9]{1}[Z]{1}[0-9]{1}/,
        number: /^[0-9]*$/,
        fo_otp: /^[0-9]+$/,
        pincode: /^[0-9]{6}$/,
        zipcode: /^[a-zA-Z0-9]{1}([a-zA-Z0-9-\s]+){4,9}$/,
        aadhar: /^[0-9]{12}$/,
        vid: /^[0-9]{16}$/,
        fo_user: /^[a-zA-Z][a-zA-Z0-9_\.\-]*$/,
        fo_password: /(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*[\@\!\#\%\^\$\&\`\*\-\_\+])(?=.*[a-zA-Z0-9\@\!\#\%\^\$\&\`\*\-\_\+]*$).{8,15}/,
        fo_secans: /^[a-zA-Z0-9@._*\/\-]+(\s+[a-zA-Z0-9@._*\/\-\s]+)*$/,
        otp: /^[0-9]{6}$/,
        eid: /^[0-9]{12}[E][S][0-9a-zA-Z]{1}$/,
        svat: /^[A-Za-z0-9\/]{6,25}$/,
        othr: /^[A-Za-z0-9\/]{6,25}$/,

        cst: /^[A-Za-z0-9]{6,25}$/,
        entax: /^[A-Za-z0-9]{6,25}$/,
        etax: /^[A-Za-z0-9]{6,25}$/,
        et: /^[A-Za-z0-9]{6,25}$/,
        ent: /^[A-Za-z0-9]{6,25}$/,
        hlt: /^[A-Za-z0-9]{6,25}$/,
        hltax: /^[A-Za-z0-9]{6,25}$/,
        seact: /^[A-Za-z0-9]{6,25}$/,
        exact: /^[A-Za-z0-9]{6,25}$/,
        llpin: /^[A-Za-z0-9]{6,25}$/,
        ce: /^[A-Za-z0-9]{6,25}$/,
        svtax: /^[A-Za-z0-9]{6,25}$/,
        cin: /^[A-Za-z0-9]{6,25}$/,
        llp: /^[A-Za-z0-9\-]{6,25}$/,
        iec: /^[A-Za-z0-9]{6,25}$/,
        mnt: /^[A-Za-z0-9]{6,25}$/,
        globalpassport: /^[A-Za-z0-9 -\/]{8,15}$/,
        trn: /[0-9]{12}(T|t)(R|r)(N|n)$/,

        name: /^[a-zA-Z0-9\_&'\-\.\/\,()?@!#%$~*;:|+= ]{1,99}$/,
        buidno: /^[a-zA-Z0-9 \/_\-\,\.]{1,60}$/,
        floorno: /^[a-zA-Z0-9\-\\\/\.\, ]{1,60}$/,
        faxno: /^[0-9]{11,16}$/,
        tName: /^[a-zA-Z0-9\_&'\-\.\/\,()?@!#%$~*;:|+= ]{1,99}$/,

        reason: /^[a-zA-Z0-9\_\-\/.,&%$ ]{1,500}$/,
        din: /^[0-9]{8}$/,
        acno: /^[A-Za-z0-9]{6,20}$/,

        pwdtooltip_user: /^([a-zA-Z0-9\_\-\.]){8,15}$/,
        pwdtooltip_uppercase: /[A-Z]/,
        pwdtooltip_lowercase: /[a-z]/,
        pwdtooltip_num: /[0-9]/,
        pwdtooltip_symbol: /[\@\!\#\%\^\$\&\`\*\-\_\+]+/,
        pwdtooltip_pwd: /(?=.*[a-z])(?=.*[A-Z])(?=.*[0-9])(?=.*^[a-zA-Z0-9\@\!\#\%\^\$\&\`\*\-\_\+]*$).{8,15}/,
        latlng: /^-?([1-8]?[1-9]|[1-9]0)\.{1}\d{1,6}/,
        nrtp: /^[0-9]{4}[a-zA-Z]{3}[0-9]{5}[N][R][0-9a-zA-Z]{1}$/,
        unlglnm: /^[a-zA-Z0-9\_&'\-\.\/\,()?@!#%$~*;:|+= ]{1,100}$/,
        unauthname: /^[a-zA-Z0-9\_&'\-\.\/\,\}\]\[""()?@!#%$~*;:|+= ]{1,100}$/,
        quantity: /^([-]?[0-9]{0,15}|[-]?[0-9]{0,15}\.{1}[0-9]{0,2})$/,
        itcqty: /^([0-9]{0,15}|[0-9]{0,15}\.{1}[0-9]{0,2})$/,
        uqc: /^[a-zA-Z]{0,30}$/,
        desc: /^[a-zA-Z0-9\/\-/\s/g]*$/,
        srn: /^[A-Z0-9]{8,10}$/,
        tmpid: /^[0-9]{12}[T][M][P]$/,
        arid: /^[0-9]{12}[A][R][0-9a-zA-Z]{1}$/,
        address: /^[a-zA-Z0-9\-\\\/\.\, &]{1,500}$/,
        enrolmtid: /^(\d)(?!\1+$)\d{13}$/,
        esid: /^[0-9]{12}[E][S][0-9a-zA-Z]{1}$/,
        rfid: /^[0-9]{12}[R][F][0-9a-zA-Z]{1}$/
    };
    this.maxlength = {
        pan: "10",
        tan: "10",
        mobile: "10",
        tlphno: "16",
        email: "255",
        captcha: "6",
        passport: "",
        piocard: "7",
        gstin: "15",
        number: "",
        fo_otp: "",
        pincode: "6",
        aadhar: "12",
        vid: "16",
        fo_user: "",
        fo_password: "15",
        fo_secans: "",
        svat: "25",
        othr: "25",
        cst: "25",
        etax: "25",
        entax: "25",
        et: "25",
        ent: "25",
        hlt: "25",
        ce: "25",
        svtax: "25",
        cin: "25",
        llp: "25",
        iec: "25",
        mnt: "25",
        globalpassport: "25",
        trn: "15",
        name: "60",
        buidno: "60",
        floorno: "60",
        faxno: "16",
        tName: "99",
        reason: "500",
        din: "8",
        acno: "20",
        rate: "6",
        srn: "10"
    };
    this.messages = {
        pan: "ERR_PAN",
        tan: "ERR_TAN",
        mobile: "ERR_MBL_FRMT",
        tlphno: "ERR_INV_TELE",
        email: "ERR_EMAIL_FRMT",
        captcha: "ERR_CAPTCHA_FRMT",
        passport: "Invalid Passport Number",
        piocard: "Invalid PIO Card Number",
        gstin: "Invalid GSTIN",
        tmpgstin: "Invalid entry, Please enter 6-25 alphanumeric registration no.",
        number: "Invalid Number, please enter digits only",
        pincode: "Enter valid PIN code",
        aadhar: "Invalid aadhar, Please enter 12 digit aadhar number",
        vid: "Invalid VID,Please enter 16 digit VID number",
        svat: "Invalid entry, Please enter 6-25 alphanumeric state VAT registration number",
        cst: "Invalid entry, Please enter 6-25 character central sales tax number",
        etax: "Invalid entry, Please enter 6-25 character central sales tax number",
        et: "Invalid entry, Please enter 6-25 alphanumeric registration no.",
        entax: "Invalid entry, Please enter 6-25 alphanumeric registration no.",
        ent: "Invalid entry, Please enter 6-25 alphanumeric registration no.",
        hlt: "Invalid entry, Please enter 6-25 alphanumeric registration no.",
        hltax: "Invalid entry, Please enter 6-25 alphanumeric registration no.",
        seact: "Invalid entry, Please enter 6-25 alphanumeric registration no.",
        exact: "Invalid entry, Please enter 6-25 alphanumeric registration no.",
        llpin: "Invalid entry, Please enter 6-25 alphanumeric Identification no.",
        ce: "Invalid entry, Please enter 6-25 character alphanumneic central excise number",
        svtax: "Invalid entry, Please enter 6-25 character alphanumeric service tax registration number",
        cin: "Invalid entry, Please enter 6-25 character alphanumeric Corporate identity number",
        llp: "Invalid entry, Please enter 6-25 character alphanumeric LLP registration number",
        iec: "Invalid entry, Please enter 6-25 character alphanumeric Importer/Exporter code number",
        mnt: "Invalid entry, Please enter 6-25 alphanumeric registration no.",
        globalpassport: "ERR_PASS_NUM",
        name: "",
        buidno: "",
        floorno: "",
        faxno: "",
        tName: "",
        reason: "",
        din: "ERR_INV_DIN",
        acno: "",
        srn: "ERR_INV_SRN"
    };
    this.pan = function(value) {
        return this.formats.pan.test(value);
    };
    this.acno = function(value) {
        return this.formats.acno.test(value);
    };
    this.din = function(value) {
        return this.formats.din.test(value);
    };
    this.faxno = function(value) {
        return this.formats.faxno.test(value);
    };
    this.mobile = function(value) {
        return this.formats.mobile.test(value);
    };
    this.captcha = function(value) {
        return this.formats.captcha.test(value);
    };
    this.cin = function(value) {
        return this.formats.cin.test(value);
    };
    this.iec = function(value) {
        return this.formats.iec.test(value);
    };
    this.svat = function(value) {
        return this.formats.svat.test(value);
    };
    this.ce = function(value) {
        return this.formats.ce.test(value);
    };
    this.svtax = function(value) {
        return this.formats.svtax.test(value);
    };
    this.svat = function(value) {
        return this.formats.svat.test(value);
    };
    this.cst = function(value) {
        return this.formats.cst.test(value);
    };
    this.email = function(value) {
        return this.formats.email.test(value);
    };
    this.name = function(value) {
        return this.formats.name.test(value);
    };
    this.buidno = function(value) {
        return this.formats.buidno.test(value);
    };
    this.floorno = function(value) {
        return this.formats.floorno.test(value);
    };
    this.checkGstn = function(gst) {

        var factor = 2,
            sum = 0,
            checkCodePoint = 0,
            i, j, digit, mod, codePoint, cpChars, inputChars;
        cpChars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        inputChars = gst.trim().toUpperCase();

        mod = cpChars.length;
        for (i = inputChars.length - 1; i >= 0; i = i - 1) {
            codePoint = -1;
            for (j = 0; j < cpChars.length; j = j + 1) {
                if (cpChars[j] === inputChars[i]) {
                    codePoint = j;
                }
            }

            digit = factor * codePoint;
            factor = (factor === 2) ? 1 : 2;
            digit = (digit / mod) + (digit % mod);
            sum += Math.floor(digit);
        }
        checkCodePoint = ((mod - (sum % mod)) % mod);

        return gst + cpChars[checkCodePoint];
    };
    this.gstin = function(gst) {
        if (this.formats.gstin.test(gst)) {
            var substrgst = gst.substr(0, 14);
            if (gst === this.checkGstn(substrgst)) {
                return true;
            }
        }
        return false;
    };
    this.isNumber = function(val) {
        return this.formats.number.test(val);
    };
    this.invArray = function(array) {
        if (Object.prototype.toString.call(array) === "[object Number]") {
            array = String(array);
        }

        if (Object.prototype.toString.call(array) === "[object String]") {
            array = array.split("").map(Number);
        }

        return array.reverse();
    };

    this.aadhar = function(value) {
        if (!this.formats.aadhar.test(value)) {
            return false;
        }

        var d = [
                [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
                [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
                [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
                [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
                [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
                [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
                [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
                [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
                [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
                [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]
            ],
            p = [
                [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
                [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
                [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
                [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
                [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
                [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
                [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
                [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]
            ],
            inv = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9],
            c = 0,
            invertedArray = this.invArray(value),
            i;

        for (i = 0; i < invertedArray.length; i = i + 1) {
            c = d[c][p[(i % 8)][invertedArray[i]]];
        }

        return (c === 0);
    };
    this.isValidTmpId = function(val) {
        return this.formats.tmpid.test(val);
    };
    this.isValidARId = function(val) {
        return this.formats.arid.test(val);
    };
    this.isValidESId = function(val) {
        return this.formats.esid.test(val);
    };
    this.isValidRFId = function(val) {
        return this.formats.rfid.test(val);
    };
});

myApp.service('hbax', ['$http', '$q', function($http, $q) {
    this.post = function(url, data, repetition) {
        var promise = $q.defer();
        var hbax = this;
        repetition = repetition || 3;
        $http({
            url: url,
            method: "POST",
            data: data
        }).then(function(response) {
            if (response.data && !response.data.id && repetition > 0) {
                repetition--;
                hbax.post(url, data, repetition);
            } else {
                promise.resolve(response.data);
            }
        }, function(error, status) {
            promise.reject({
                'code': error.status,
                'msg': "Error in uploading document"
            });
        });

        /*promise.promise.cancel = function () {
        	promise.reject('CANCELLED')
        };*/
        return promise.promise;
    }

    this.get = function(url, repetition, data) {
        var promise = $q.defer();
        var hbax = this;
        repetition = repetition || 3;
        $http({
            url: url,
            method: "GET",
            data: data
        }).then(function(response) {
            if (response.data && !response.data.id && repetition > 0) {
                repetition--;
                hbax.get(url, data, repetition);
            } else {
                promise.resolve(response.data);
            }

        }, function(error, status) {
            promise.reject({
                'code': error.status,
                'msg': "Error in uploading document"
            });
        });
        return promise.promise;
    }
}]);

myApp.service('ajax', ['$http', '$q', '$rootScope', 'httpLoader', "$route", function($http, $q, $rootScope, httpLoader, $route) {
    this.isAuthorized = function() {
        var timerflag = sessionStorage.getItem('timerflag');
        if (timerflag == null) {
            timerflag = new Date().getTime();
            sessionStorage.setItem('timerflag', timerflag);
        }
        var currenttime = new Date().getTime();
        if (currenttime - timerflag > 600000) {
            $().keepalive();
            timerflag = new Date().getTime();
            sessionStorage.setItem('timerflag', timerflag);
        }
    };
    this.post = function(url, data, headers, beforeSend, complete, ignoreDuplicate) {
        var deferred = $q.defer(),
            ajax = this;
        if (!headers) {
            headers = {};
        }
        if ($().getConstant("at")) {
            headers.at = $().getConstant("at");
        }
        $http({
            url: url,
            method: "POST",
            data: data,
            headers: headers,
            beforeSend: beforeSend,
            complete: complete,
            rejectDuplicateRequest: true,
            ignoreDuplicateRequest: ignoreDuplicate
        }).then(function(response) {
            var x = response.headers();
            if (x && x.at) {
                $().setConstant("at", x.at);
            }
            deferred.resolve(response.data);
        }, function(error, status) {
            deferred.reject({
                "code": error.status,
                "msg": "System Error: Unable to load data"
            });
        })['finally'](function() {
            $().resetAlive();
        });
        deferred.promise.cancel = function() {
            deferred.reject('CANCELLED')
        };
        return deferred.promise;
    };

    this.get = function(url, data, headers, beforeSend, complete, ignoreDuplicate) {
        var deferred = $q.defer(),
            ajax = this;
        if (!headers) {
            headers = {};
        }
        if ($().getConstant("at")) {
            headers.at = $().getConstant("at");
        }

        $http({
            url: url,
            method: "GET",
            data: data,
            params: data,
            headers: headers,
            beforeSend: beforeSend,
            complete: complete,
            rejectDuplicateRequest: true,
            ignoreDuplicateRequest: ignoreDuplicate
        }).then(function(response) {
            var x = response.headers();
            if (x && x.at) {
                $().setConstant("at", x.at);
            }
            deferred.resolve(response.data);
        }, function(error, status) {
            deferred.reject({
                "code": error.status,
                "msg": "System Error: Unable to load data"
            });
            if (ajax.pendingReq() === 0) {
                setTimeout(function() {
                    $rootScope.$emit("errors", {});
                }, 1000);

            }
        })['finally'](function() {
            $().resetAlive();
        });
        deferred.promise.cancel = function() {
            deferred.reject('CANCELLED')
        };
        return deferred.promise;
    };
    this.getErrorMessage = function(code) {
        switch (code) {
            case 400:
                return "Bad Request";
            case 401:
                return "Unauthorized";
            case 403:
                return "Forbidden";
            case 404:
                return "Not Found";
            case 500:
                return "Internal Server Error";
            case -1:
                return "Gateway Timeout";
            default:
                return "";
        }
    };
    this.pendingReq = function() {
        return httpLoader.pending();
    };
}]);

/* Directives */
myApp.directive('showTab', function() {
    return {
        link: function(scope, element, attrs) {
            element.click(function(e) {
                e.preventDefault();
                $(element).tab('show');
            });
        }
    };
});
myApp.directive('showacc', function() {
    return {
        link: function(scope, element, attrs) {
            element.click(function(e) {
                e.preventDefault();
            });
        }
    };
});
myApp.directive('timepicker', function() {
    return {
        require: '?ngModel',
        link: function(scope, element, attrs, ctrl) {
            $(element).datepicker({
                date: false,
                time: true,
                format: 'hh:mm A',
                shortTime: true
            });

            /*$(element).mask("99/99/9999", {
            	placeholder: $().getConstant('DATE_FORMAT')
            });*/
            element.on("paste", function() {
                var val = element.value;
                ctrl.$modelValue = val;
                ctrl.$viewValue = val;
                ctrl.$setViewValue(val);
                ctrl.$commitViewValue();
                ctrl.$render();
            })
        }
    };
});
myApp.directive('datepicker', function() {
    return {
        require: '?ngModel',
        link: function(scope, element, attrs, ctrl) {
            $(element).datepicker({
                'clearButton': true,
                'weekoff': false
            });
            $(element).mask("99/99/9999", {
                placeholder: $().getConstant('DATE_FORMAT')
            });
            element.on("paste", function() {
                var val = element.value;
                ctrl.$modelValue = val;
                ctrl.$viewValue = val;
                ctrl.$setViewValue(val);
                ctrl.$commitViewValue();
                ctrl.$render();
            })
        }
    };
});
myApp.directive('pan', function() {
    return {
        link: function(scope, element, attrs) {
            $(element).mask("aaaaa9999a", {
                "placeholder": "",
                autoclear: false
            });
        }
    };
});
myApp.directive('confirmDialogue', function() {
    return {
        restrict: "E",
        scope: {
            title: "@",
            message: "@",
            callback: "&",
            cancelcallback: "&",
            okTitle: "@",
            cancelTitle: "@"
        },
        template: '<div id="confirmDlg" class="modal fade fade-scale" role="dialog"><div class="modal-dialog sweet"><div class="modal-content"><div class="modal-body"><div class="m-icon m-warning pulseWarning"><span class="micon-body pulseWarningIns"></span><span class="micon-dot pulseWarningIns"></span></div><h2>{{title}}</h2><p style = "white-space : pre-line">{{message}}</p></div><div class="modal-footer"><a class="btn btn-default" data-dismiss="modal" ng-click="cancelcallback()">{{cancelTitle}}</a><a class="btn btn-primary" ng-click="callback()" target="_blank" >{{okTitle}}</a></div></div></div></div>'
    };
});
myApp.directive('ceilingDialogue', function() {
    return {
        restrict: "E",
        scope: {
            title: "@",
            message: "@",
            callback: "&",
            okTitle: "@",
        },
        template: '<div id="ceilingDlg" class="modal fade fade-scale" role="dialog"><div class="modal-dialog sweet"><div class="modal-content"><div class="modal-body"><div class="m-icon m-warning pulseWarning"><span class="micon-body pulseWarningIns"></span><span class="micon-dot pulseWarningIns"></span></div><h2>{{title}}</h2><p>{{message}}</p></div><div class="modal-footer"><a class="btn btn-primary" ng-click="callback()" target="_blank" >{{okTitle}}</a></div></div></div></div>'
    };
});
myApp.directive('cncloutDialogue', function() {
    return {
        restrict: "E",
        scope: {
            title: "@",
            message: "@",
            callback: "&",
            okTitle: "@"
        },
        template: '<div id="cncloutDlg" class="modal fade fade-scale" role="dialog"><div class="modal-dialog sweet"><div class="modal-content"><div class="modal-body"><div class="m-icon m-success loading"><span class="m-line m-tip animateSuccessTip"></span><span class="m-line m-long animateSuccessLong"></span><div class="m-placeholder"></div><div class="m-fix"></div></div><h2>{{title}}</h2><p>{{message}}</p></div><div class="modal-footer"><a class="btn btn-primary" ng-click="callback()" target="_blank" >{{okTitle}}</a></div></div></div></div>'
    };
});
myApp.directive('errorDialogue', function() {
    return {
        restrict: "E",
        scope: {
            title: "@",
            message: "@",
            cancelTitle: "@"
        },
        template: '<div id="errorDlg" class="modal fade fade-scale" role="dialog"><div class="modal-dialog sweet"><div class="modal-content"><div class="modal-body"><div class="m-icon m-error"><span class="x-mark"><span class="m-line m-left"></span><span class="m-line m-right"></span></span></div><h2>{{title}}</h2><p>{{message}}</p></div><div class="modal-footer"><a class="btn btn-default" data-dismiss="modal">{{cancelTitle}}</a></div></div></div></div>'
    };
});
myApp.directive('successDialogue', function() {
    return {
        restrict: "E",
        scope: {
            title: "@",
            message: "@"
        },
        template: '<div id="successDlg" class="modal fade fade-scale" role="dialog"><div class="modal-dialog sweet"><div class="modal-content"><div class="modal-body"><div class="m-icon m-success loading"><span class="m-line m-tip animateSuccessTip"></span><span class="m-line m-long animateSuccessLong"></span><div class="m-placeholder"></div><div class="m-fix"></div></div><h2>{{title}}</h2><p>{{message}}</p></div></div></div></div>'
    };
});
myApp.directive('alertMessage', function() {
    return {
        restrict: "E",
        scope: {
            title: "@",
            type: "@",
            message: "@"
        },
        template: '<div class="alert alert-{{type}}"><a class="close" data-dismiss="alert" aria-label="close">&times;</a><strong>{{title}}</strong> {{message}}.</div>'
    };
});
myApp.directive('bankDialogue', function() {
    return {
        restrict: "E",
        scope: {
            title: "@",
            message: "@",
            submsg: "@",
            callback: "&",
            okTitle: "@",
            viewskipbtn: "@"
        },
        template: function(attrs) {
            var isNewPopup = attrs[0].attributes[0].nodeValue;
            if (isNewPopup) {
                var output = '<div id="confirmDlg" class="modal fade fade-scale" role="dialog"><div class="modal-dialog sweet" style="width:470px !important"><div class="modal-content"><div class="modal-body"><div class="bankWarning"><i class="fa fa-exclamation-triangle fa-3x " aria-hidden="true" style="font-size: larger;"></i>Warning</div><p>{{title}}</p><p class="text-justify">{{message}}</p><p class="text-justify">{{submsg}}</p></div><div class="modal-footer"><a class="btn btn-primary" ng-click="callback()" target="_blank" >{{okTitle}}</a><a class="btn btn-default" data-dismiss="modal" target="_blank">CANCEL</a></div></div></div></div>';
                return output;
            } else {
                var output = '<div id="confirmDlg" class="modal fade fade-scale" role="dialog"><div class="modal-dialog sweet" style="width:464px !important"><div class="modal-content"><div class="modal-body"><div class="m-icon m-warning pulseWarning"><span class="micon-body pulseWarningIns"></span><span class="micon-dot pulseWarningIns"></span></div><p class="text-justify">{{message}}</p></div><div class="modal-footer"><a class="btn btn-primary" ng-click="callback()" target="_blank" >{{okTitle}}</a><a class="btn btn-primary" data-dismiss="modal" ng-if="viewskipbtn==1">SKIP</a></div></div></div></div>';
                return output;
            }
        },
        link: function(scope, element, attrs) {
            $('#confirmDlg').on('shown.bs.modal', function() {
                $(this).find('button[id="okTitle"]').focus();
            });
            console.log('Testing');
        }
    };
});

myApp.directive('revokeAuthDialogue', function() {
    return {
        restrict: "E",
        scope: {
            title: "@",
            message: "@",
            submsg: "@",
            callback: "&",
            okTitle: "@",
            viewskipbtn: "@"
        },
        template: function(attrs) {
            var isNewPopup = attrs[0].attributes[0].nodeValue;
            if (isNewPopup) {
                var output =
                    '<div id="confirmDlg" class="modal fade fade-scale" role="dialog">' +
                    '<div class="modal-dialog sweet" style="width:75% !important">' +
                    '<div class="modal-content">' +
                    '<div class="modal-body" style = "padding: 40px 40px 0px 40px;">' +
                    '<p class="text-justify" style="align-items: center;flex-direction: column;justify-content: center;display: flex;">{{message}} <span class="break-here" style="display: block;">If you wish to continue, kindly enter the valid reason and click on Revoke button.</span></p>' +
                    '<div class="form-group" style="display:flex; width: 100%; gap: 1rem; justify-content: center; align-items: center;">' +
                    '<label for="revokeReason" style="font-weight:normal">Reason for revoke</label>' +
                    '<input id="revokeReason" ng-model="revokeReason" maxlength="500" placeholder="Please specify the reason for revoke(maximum 500 characters)" style="width:75%; height:48px; display:flex; align-items:center; vertical-align:middle;" />' +
                    '</div>' +
                    '</div>' +
                    '<div class="modal-footer">' +
                    '<a class="btn btn-default" style="width: 18rem;" data-dismiss="modal" ng-click="clearReason()" target="_blank">CANCEL</a>' +
                    '<a class="btn btn-primary" style="width: 18rem;" ng-click="onOk()" target="_blank">{{okTitle}}</a>' +
                    '</div>' +
                    '</div>' +
                    '</div>' +
                    '</div>';
                return output;
            }
        },
        link: function(scope, element, attrs) {
            $('#confirmDlg').on('shown.bs.modal', function() {
                $(this).find('button[id="okTitle"]').focus();
            });
            scope.clearReason = function() {
                scope.revokeReason = '';
            };
            scope.onOk = function() {
                scope.callback({
                    revokeReason: scope.revokeReason
                });
                scope.revokeReason = '';
            };
        }
    };
});
/* CR#18614 code changes start 
myApp.directive('compDialogue', function(){
	return {
		restrict: "E",
		scope: {
			title : "@",
			message : "@",
			callback : "&"
		},
		template : '<div id="compWdDlg" class="modal fade fade-scale" role="dialog"><div class="modal-dialog sweet" style="width:520px !important"><div class="modal-content"><div class="modal-body"><div class="popup-warning-icon" ><i class="fa fa-exclamation-triangle fa-3x " aria-hidden="true" style="font-size: larger;"></i><br> Warning</div><p class="text-justify">{{message}}</p></div><div class="modal-footer"> <a class="btn btn-primary" ng-click="callback()" target="_blank" >OK</a></div></div></div></div>'
	};
});*/
/* CR#18614 code changes end */
myApp.directive('adhrTable', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {
            rmdbtnviewvalue: "@",
            adhrheadingmsg: "@",
            data: "=",
            callback: "&",
            cancelcallback: "&",
            sendvfyreqbtnTitle: "@",
            rmdbtnTitle: "@"
        },
        template: '<div id="adhrtableV" class="modal fade fade-scale" role="dialog"> <div class="modal-dialog sweet" style="width :850px"> <div class="modal-content"> <div class="modal-body"><div class = "row"><div class="col-xs-12"> <h4> <b data-ng-bind="adhrheadingmsg"></b></h4></div> </div></div><div class="modal-footer"> <a class="btn btn-primary"  ng-click="callback()" target="_blank" >{{sendvfyreqbtnTitle}}</a> <a class="btn btn-primary" data-dismiss="modal" data-ng-disabled="rmdbtnviewvalue==1" ng-click="cancelcallback()">{{rmdbtnTitle}}</a> <div class ="row"><div class="col-xs-12"><p>NOTE : For future reference you can access this link again through <span style="text-decoration: underline;">Dashboard>My Profile>Aadhaar Authentication Status</span></p></div></div></div> </div> </div> </div>',
    };
});

// CR-23498 code changes
myApp.directive('caNumpop', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {

            adhrheadingmsg: "@",
            callback: "&",
            cancelcallback: "&",
            sendvfyreqbtnTitle: "@",
            rmdbtnTitle: "@"
        },
        template: '<div id="caNumpopupV" class="modal fade fade-scale" role="dialog"> <div class="modal-dialog sweet" style="width :850px"> <div class="modal-content"> <div class="modal-body"><div class = "row"><div class="col-xs-12"> <h4><b data-ng-bind="adhrheadingmsg"></b></h4></div> </div></div><div class="modal-footer"> <a class="btn btn-primary"  ng-click="callback()" target="_blank" >{{sendvfyreqbtnTitle}}</a> <a class="btn btn-primary" data-dismiss="modal" ng-click="cancelcallback()">{{rmdbtnTitle}}</a> <div class ="row"><div class="col-xs-12"></div></div></div> </div> </div> </div>',
    };
});
myApp.directive('enableComppop', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {

            adhrheadingmsg: "@",
            callback: "&",
            cancelcallback: "&",
            sendvfyreqbtnTitle: "@",
            rmdbtnTitle: "@"
        },
        template: '<div id="enableCompPPV" class="modal fade fade-scale" role="dialog"> <div class="modal-dialog sweet" style="width :850px"> <div class="modal-content"> <div class="modal-body "><div class="popup-warning-icon" ><i class="fa fa-exclamation-triangle fa-3x " aria-hidden="true" style="font-size: larger;"></i><br> Warning</div><div class = "row"><div class="col-xs-12"> <h4><b data-ng-bind="adhrheadingmsg"></b></h4></div> </div></div><div class="modal-footer"> <a class="btn btn-primary"  ng-click="callback()" target="_blank" >{{sendvfyreqbtnTitle}}</a> <a class="btn btn-primary" data-dismiss="modal" ng-click="cancelcallback()">{{rmdbtnTitle}}</a> <div class ="row"><div class="col-xs-12"></div></div></div> </div> </div> </div>',
    };
});
// CR-25826 code changes
myApp.directive('anxVpop', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {
            anxvheadingmsg1: "@",
            anxvheadingmsg2: "@",
            callback: "&",
            cancelcallback: "&",
            sendvfyreqbtnTitle: "@",
            rmdbtnTitle: "@"
        },
        template: '<div id="anxPopupV" class="modal fade fade-scale" role="dialog"> <div class="modal-dialog sweet" style="width :850px"> <div class="modal-content"> <div class="modal-body"><div class="row"><div class="col-xs-12"> <h4><b data-ng-bind="anxvheadingmsg1"></b><br/><br/><b data-ng-bind="anxvheadingmsg2"></b></h4></div> </div></div><div class="modal-footer"> <a class="btn btn-primary" ng-click="callback()" target="_blank">{{sendvfyreqbtnTitle}}</a> <a class="btn btn-primary" data-dismiss="modal" ng-click="cancelcallback()">{{rmdbtnTitle}}</a> <div class="row"><div class="col-xs-12"><p>NOTE : For Filing Annexure V Form you can also access <span style="text-decoration: underline;"> Dashboard>Services>User Services>GTA>Opting Forward Charge payment by GTA (Annexure V)</span></p></div></div></div></div></div></div>',
    };
});

// CR-19140 changes
myApp.directive('adhrRefundTable', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {
            data: "=",
            callback: "&",
            cancelcallback: "&",
            sendvfyreqbtnTitle: "@",
            refundText: "@",
            rmdbtnTitle: "@"
        },
        template: '<div id="adhrrefundtableV" class="modal fade fade-scale" role="dialog"> <div class="modal-dialog sweet" style="width :850px"> <div class="modal-content"> <div class="modal-body"><div class = "row"><div class="col-xs-12"> <h4> <b>{{refundText}}</b></h4></div> </div></div><div class="modal-footer"> <a class="btn btn-primary" ng-if="sendvfyreqbtnTitle !== \'undefined\'" ng-click="callback()" target="_blank" >{{sendvfyreqbtnTitle}}</a> <a class="btn btn-primary" data-dismiss="modal" ng-click="cancelcallback()">{{rmdbtnTitle}}</a> <div class ="row"><div class="col-xs-12"><p>NOTE : For future reference you can access this link again through <span style="text-decoration: underline;">Dashboard>My Profile>Aadhaar Authentication Status</span></p></div></div></div> </div> </div> </div>',
    };
});

myApp.directive('turnovrWarnPopup', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {
            data: "=",
            callback: "&",
            cancelcallback: "&",
            sendvfyreqbtnTitle: "@",
            rmdbtnTitle: "@"
        },
        template: '<div id="turnOvrWartable" class="modal fade fade-scale" role="dialog"><div class="modal-dialog sweet"><div class="modal-content"><div class="modal-body"><div class="row warningCls1"><div class=""><h4><i class="fa fa-exclamation-circle" style="font-size: 20px;color:red;"><b style=" padding: 6px;">Warning</b></i></h4></div><p class="textClr"></p></div><div class="modal-footer"><div class="btnAlign"><a class="btn btn-primary"  ng-click="callback()" data-dismiss="modal">Yes</a><a class="btn btn-primary" data-dismiss="modal" ng-click="cnconfirmFunction()">No</a></div></div></div></div>',
    };
});
myApp.directive('finalApprovedTurnover', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {
            data: "=",
            callback: "&",
            cancelcallback: "&",
            sendvfyreqbtnTitle: "@",
            rmdbtnTitle: "@"
        },

        template: '<style>.w-10 {width: 8%}.w-35 {width: 25%}.w-45 {width: 45%}.txtAlign {text-align: right}</style><div id="finturnoverSumtable" class="modal fade fade-scale" role="dialog"><div class="modal-dialog modal-lg sweet"><div class="modal-content pdfPopupScroll"><div class="modal-header"><button type="button" class="close" data-dismiss="modal">×</button></div><div class="modal-body"><div><div class="turnoverContainer"><h4 class="tlt1">Statement of Turnover for a Financial Year</h4><div class="tableContainer"><div><table class="table table-striped table-bordered finClass"><tr><td>Financial Year</td><td> {{data.fy}}</td></tr></table></div><div class=""><table class="table table-striped table-bordered"><tr><td class="w-10">1.</td><td class="w-35">GSTIN</td><td> {{data.gstin}}</td></tr><tr><td>2.(A)</td><td>Legal name</td><td colspan="14"> {{data.legName || "-"}}</td></tr><tr><td>2.(B)</td><td>Trade name,if any</td><td colspan="14"> {{data.tradeName || "-"}}</td></tr></table></div><div><h4 class="subHeadCls"><span>3. </span>Turnover of the Financial Year for the GSTIN above</h4><div style="text-align: right;">(Amount in ₹ in tables)</div><div class="table-responsive"><table class="table table-striped table-bordered turnoverTable"><tr><td class="w-10">(i)</td><td class="w-35">System computed Turnover</td><td style="text-align: right;"> {{data.gstinSysTo.toPrecision() | currency: " " }}</td><td>As on Date : {{data.finalToDate}}</td></tr><tr><td>(ii)</td><td>Reported by Taxpayer</td><td style="text-align: right;"> {{data.gstinuserTo.toPrecision() | currency: " "}}</td><td><div><p>ARN : {{data.arn || "-" }} </p><p>ARN Date : {{data.arnDate || "-" }} </p></div></td></tr><tr><td>(iii)</td><td>Updated by Tax-Officer</td><td style="text-align: right;"> {{data.gstinOffUpdatedTo.toPrecision() | currency: " "}}</td><td><div><p>Reference Number : {{data.refNum || "-" }} </p><p>Reference Date : {{data.refDate || "-"}} </p></div></td></tr><tr><td>(iv)</td><td><div><p>Tax Officer Details</p></div></td><td colspan="2"><div><p> Name : {{data.toName || "-"}} </p><p> Designation : {{data.toDegination || "-" }}</p><p> Jurisdiction : {{data.toJur || "-"}} </p></div></td></tr><tr><td>(v)</td><td>Final Turnover</td><td style="text-align: right;">{{ (data.gstinFinalTo != null ) ? (data.gstinFinalTo.toPrecision() | currency: " ") : "-"}}</td><td>As on Date : {{data.displayToDate}}</td></tr></table></div></div><div><span>Note:</span> Final turnover to be updated as and when the actual returns are being filed.</div><div><h4 class="subHeadCls"><span>4.</span>Aggregate Turnover(PAN Based)</h4><div class="table-responsive"><table class="table table-striped table-bordered aggturnoverTable"><tr><td class="w-10">Sr.No</td><td class="w-45">Description</td><td>Number/Amount</td></tr><tr style="text-align: center;"><td>(1)</td><td>(2)</td><td>(3)</td></tr><tr><td>1.</td><td>No. of registrations on the same PAN across the country</td><td class="txtAlign">{{data.noOfTp}}</td></tr><tr><td>2.</td><td>Out of (1) above, No. of Taxpayers who have filed all returns as on {{data.finalToDate}}</td><td class="txtAlign">{{data.noOfFiledTp}}</td></tr><tr><td>3.</td><td>Out of (1) above, No. of registration(s) who have updated the Turnover as on {{data.finalToDate}}</td><td class="txtAlign">{{data.noOfTpUpdatedTo}}</td></tr><tr><td>4.</td><td>System Computed Aggregate Turnover as on {{data.finalToDate}}</td><td class="txtAlign">{{(data.aggSysTo != null) ? (data.aggSysTo.toPrecision() | currency : " ") : "-"}}</td></tr><tr><td>5.</td><td>Aggregate Turnover based on Taxpayer’s inputs as on {{data.finalToDate}}</td><td class="txtAlign">{{(data.aggUserTo != null) ? (data.aggUserTo.toPrecision() | currency : " ") : "-"}}</td></tr><tr><td>6.</td><td>Aggregate Turnover based on Tax-officers review as on {{data.displayToDate}}</td><td class="txtAlign">{{(data.aggOffTo != null) ? (data.aggOffTo.toPrecision() | currency : " ") : "-"}}</td></tr><tr><td>7.</td><td>Final Aggregate Turnover {{data.displayToDate}}</td><td class="txtAlign">{{(data.aggFinalTo != null) ? (data.aggFinalTo.toPrecision() | currency : " ") : "-"}}</td></tr></table></div></div><div><div style="font-weight: bold;"><span style="text-decoration: underline;">Disclaimer:</span><span> This is a system generated pdf and it requires no signing.</span></div><br/><div style="font-weight: bold;"><span style="text-decoration: underline;">Note: Last updated on - {{data.displayToDate}}</span></div></div></div></div></div></div><div class="modal-footer"><div class="row"><a class="btn btn-primary" ng-click="callback()">Download</a></div></div></div></div></div>',
    };
});
myApp.directive('previewTurnover', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {
            data: "=",
            callback: "&",
            cancelcallback: "&",
            sendvfyreqbtnTitle: "@",
            rmdbtnTitle: "@"
        },
        template: '<style>.w-10 {width: 10%}.w-35 {width: 35%}</style><div id="turnoverSumtable" class="modal fade fade-scale" role="dialog"><div class="modal-dialog modal-lg sweet"><div class="modal-content"><div class="modal-header"><button type="button" class="close" data-dismiss="modal">×</button></div><div class="modal-body"><div><div class="turnoverContainer"><h4 class="tlt1">Declaration of Turnover for a Financial Year</h4><div class="tableContainer"><div><table class="table table-striped table-bordered finClass"><tr><td>Financial Year</td><td> {{data.fy}}</td></tr></table></div><div class=""><table class="table table-striped table-bordered"><tr><td class="w-10">1.</td><td class="w-35">GSTIN</td><td> {{data.gstnId}}</td></tr><tr><td>2.(A)</td><td>Legal name</td><td colspan="14"> {{data.legalName || "-" }}</td></tr><tr><td>2.(B)</td><td>Trade name,if any</td><td colspan="14"> {{data.tradeName || "-"}}</td></tr><tr><td>2.(C)</td><td>ARN</td><td colspan="14">-</td></tr><tr><td>2.(D)</td><td>ARN Date</td><td colspan="14">-</td></tr></table></div><div><h4 class="subHeadCls"><span>3. </span>Turnover of the Financial Year for the GSTIN above</h4><div style="text-align: right;">(Amount in ₹ in tables)</div><div class="table-responsive"><table class="table table-striped table-bordered turnoverTable"><tr><td class="w-10">(i)</td><td class="w-35">System Computed Turnover</td><td style="text-align: right;"> {{data.sysGstinTO.toPrecision() | currency: " "}}</td></tr><tr><td>(ii)</td><td>Reported by Taxpayer</td><td style="text-align: right;"> {{data.userEntry.toPrecision() | currency: " "}}</td></tr></table></div></div></div></div></div></div><div class="modal-footer"><div class="row"><a class="btn btn-primary" ng-click="callback()">Download</a></div></div></div></div></div>',
    };
});
myApp.directive('finalTurnover', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {
            data: "=",
            callback: "&",
            cancelcallback: "&",
            sendvfyreqbtnTitle: "@",
            rmdbtnTitle: "@"
        },
        template: '<style>.w-10 {width: 10%}.w-35 {width: 35%}</style><div id="finturnoverSumtable" class="modal fade fade-scale" role="dialog"><div class="modal-dialog modal-lg sweet"><div class="modal-content pdfPopupScroll"><div class="modal-header"><button type="button" class="close" data-dismiss="modal">×</button></div><div class="modal-body"><div><div class="turnoverContainer"><h4 class="tlt1">Declaration of Turnover for a Financial Year</h4><div class="tableContainer"><div><table class="table table-striped table-bordered finClass"><tr><td>Financial Year</td><td> {{data.fy}}</td></tr></table></div><div class=""><table class="table table-striped table-bordered"><tr><td class="w-10">1.</td><td class="w-35">GSTIN</td><td> {{data.gstnId}}</td></tr><tr><td>2.(A)</td><td>Legal name</td><td colspan="14"> {{data.legalName || "-" }}</td></tr><tr><td>2.(B)</td><td>Trade name,if any</td><td colspan="14"> {{data.tradeName || "-" }}</td></tr><tr><td>2.(C)</td><td>ARN</td><td colspan="14"> {{data.arnNo || "-"  }}</td></tr><tr><td>2.(D)</td><td>ARN Date</td><td colspan="14"> {{data.arnDate || "-" }}</td></tr></table></div><div><h4 class="subHeadCls"><span>3. </span>Turnover of the Financial Year for the GSTIN above</h4><div style="text-align: right;">(Amount in ₹ in tables)</div><div class="table-responsive"><table class="table table-striped table-bordered turnoverTable"><tr><td class="w-10">(i)</td><td class="w-35">System computed Turnover</td><td style="text-align: right;"> {{(data.sysGstinTO.toPrecision() | currency: " ") || "-" }}</td></tr><tr><td>(ii)</td><td>Reported by Taxpayer</td><td style="text-align: right;"> {{(data.gstinTOEnterByUser.toPrecision() | currency: " ") || "-" }}</td></tr></table></div></div><div><h4 class="subHeadCls"><span>4. </span>Verification</h4><span>I hereby solemnly affirm and declare that the information given herein above is true and correct to the best of my knowledge and belief and nothing has been concealed therefrom.</span></div><div class="row" style="margin-top: 30px;"><div class="col-sm-6 col-xs-12 "><p>Date :<strong>{{data.arnDate}}</strong></p></div><div class="col-sm-6 col-xs-12 text-right"><span><strong>Name of Authorized Signatory </strong></span><p>{{data.auth_name}}</p><span><strong>Designation / Status </strong></span><p>{{data.auth_dg}}</p></div> <div style="font-weight: bold;"><span style=" text-decoration: underline;">Note:</span> <span>To see the latest updated system computed GSTIN turnover and AATO on the PAN,Dashboard screen can be referred for the same.</span></div></div></div></div></div></div><div class="modal-footer"><div class="row"><a class="btn btn-primary" ng-click="callback()">Download</a></div></div></div></div></div>',
    };
});

myApp.directive('viewFirstSubmit', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {
            data: "=",
            callback: "&",
            cancelcallback: "&",
            sendvfyreqbtnTitle: "@",
            rmdbtnTitle: "@"
        },
        template: '<style>.w-10 {width: 10%}.w-35 {width: 35%}</style><div id="finturnoverSumtable" class="modal fade fade-scale" role="dialog"><div class="modal-dialog modal-lg sweet"><div class="modal-content pdfPopupScroll"><div class="modal-header"><button type="button" class="close" data-dismiss="modal">×</button></div><div class="modal-body"><div><div class="turnoverContainer"><h4 class="tlt1">View First Submitted Declaration </h4><div class="tableContainer"><div><table class="table table-striped table-bordered finClass"><tr><td>Financial Year</td><td> {{data.fy}}</td></tr></table></div><div class=""><table class="table table-striped table-bordered"><tr><td class="w-10">1.</td><td class="w-35">GSTIN</td><td> {{data.gstnId}}</td></tr><tr><td>2.(A)</td><td>Legal name</td><td colspan="14"> {{data.legalName || "-" }}</td></tr><tr><td>2.(B)</td><td>Trade name,if any</td><td colspan="14"> {{data.tradeName || "-" }}</td></tr><tr><td>2.(C)</td><td>ARN</td><td colspan="14"> {{data.arnNo || "-" }}</td></tr><tr><td>2.(D)</td><td>ARN Date</td><td colspan="14"> {{data.arnDate || "-" }}</td></tr></table></div><div><h4 class="subHeadCls"><span>3. </span>Turnover of the Financial Year for the GSTIN above</h4><div style="text-align: right;">(Amount in ₹ in tables)</div><div class="table-responsive"><table class="table table-striped table-bordered turnoverTable"><tr><td class="w-10">(i)</td><td class="w-35">System computed Turnover</td><td style="text-align: right;"> {{data.sysGstinTO.toPrecision() | currency: " "}}</td></tr><tr><td>(ii)</td><td>Reported by Taxpayer</td><td style="text-align: right;"> {{data.gstinTOEnterByUser.toPrecision() | currency: " "}}</td></tr></table></div></div><div><h4 class="subHeadCls"><span>4. </span>Verification</h4><span>I hereby solemnly affirm and declare that the information given herein above is true and correct to the best of my knowledge and belief and nothing has been concealed therefrom.</span></div><div class="row" style="margin-top: 30px;"><div class="col-sm-6 col-xs-12 "><p>Date :<strong>{{data.arnDate}}</strong></p></div><div class="col-sm-6 col-xs-12 text-right"><span><strong>Name of Authorized Signatory </strong></span><p>{{data.authName}}</p><span><strong>Designation / Status </strong></span><p>{{data.auth_dg}}</p></div> <div style="font-weight: bold;"><span style=" text-decoration: underline;">Note:</span> <span>To see the latest updated system computed GSTIN turnover and AATO on the PAN,Dashboard screen can be referred for the same.</span></div></div></div></div></div></div></div></div></div>',
    };
});

myApp.directive('financialYrTable', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {
            data: "=",
            callback: "&",
            cancelcallback: "&",
            sendvfyreqbtnTitle: "@",
            rmdbtnTitle: "@"
        },
        template: '<style>#finYrtable table{table-layout: fixed;}</style><div id="finYrtable" class="modal fade fade-scale" role="dialog"><div class="modal-dialog"><div class="modal-content"><div class="modal-header"><h4><b>PAN Based Change History</b><button type="button" class="close" data-dismiss="modal">×</button></h4></div><div class="modal-body"><div class="table12"><div class=""><div ng-if="!data">No Records found</div><div class="tableRs" ng-if="data">(Amount in ₹)</div><table ng-if="data" class="table inv table-bordered exp table-striped ng-table"><thead class="hhd"><tr class="tableTrHei"><th class="headerWidth2"><label>GSTIN </label></th><th class="headerWidth2"><label>ARN </label></th><th class="headerWidth2" style="width: 19%;"><label>System Calculated Turnover </label></th><th class="headerWidth2" style="width: 19%;"><label>Turnover reported by Taxpayer </label></th><th class="headerWidth2"><label>Date of changes made by Taxpayer </label></th><th class="headerWidth2"><label>Turnover updated by Tax officer</label></th></tr></thead><tbody><tr class="trow tableTrHei" data-ng-repeat="res in data"><td><label> {{res.gstnId ? res.gstnId : "Annual Aggregate Turnover Value of all GSTINs"}}</label></td><td><label> {{res.referenceID}}</label></td><td class="rightCls"><label> {{res.sysCalTurnOver.toPrecision() | currency: " "}}</label></td><td class="rightCls"><label> {{res.turnOverChanges.toPrecision() | currency: " "}}</label></td><td><label> {{res.insertTime}}</label></td><td class="rightCls"><label> {{res.updateByTaxOff.toPrecision() | currency: " "}}</label></td></tr></tbody></table></div></div></div></div></div></div>',
    };
});

//CR-18078 Rectification directives
myApp.directive('reasonRectficationTable', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {
            accidentalslip: "@",
            liablitydemand: "@",
            otherreason: "@"
        },
        template: '<style>#reasonRectTable::-webkit-scrollbar {display: none;} #reasonRectTable {overflow-y: scroll}</style><div class="modal fade" id="reasonRectTable" tabindex="-1" role="dialog" aria-labelledby="exampleModalCenterTitle" aria-hidden="true"><div class="modal-dialog modal-lg" role="document"><div class="modal-content"><div class="modal-header"><h4 class="modal-title text-center" style="color:#0b1e59" id="exampleModalCenterTitle">REASON</h4></div><div class="modal-body"><style>#modal_table_id tr:nth-child(even) {background-color: #d2dee7;} #some_table_id:nth-child(even) { background-color: #d2dee7; } #some_table_id:nth-child(odd) { background-color: #f1f1f1; } #nested:nth-child(even) { background-color: #d2dee7; } #nested:nth-child(odd) { background-color: #f1f1f1; } #reasonRectTable table,#reasonRectTable th,#reasonRectTable td { border: 1px solid white; padding: 5px; } #reasonRectTable thead { color: #fff; } #reasonRectTable tr td:nth-child(3) { text-align: center } #reasonRectTable table>thead>tr>th { text-align: left !important } #reasonRectTable textarea { width: 100%; height: 100px; } </style><table class="table table-striped"><thead class="navbar-default"><tr><th scope="col" style="width: 45%;">Reason for Rectification</th><th scope="col">Specified reason</th></tr></thead><tbody id="some_table_id"><tr ng-if="accidentalslip !== \'undefined\'"><td>Correction of clerical or arithmetical error arising from accidental slip or omission (other than correction of liablity)</td><td><textarea id="accidentalslip" data-ng-value="accidentalslip" maxlength="500" disabled>{{accidentalslip}}</textarea></td></tr><tr ng-if="liablitydemand !== \'undefined\'"><td>Correction of liablity/demand(arising due to clerical or arithmetical error)</td><td><textarea id="liablitydemand" data-ng-value="liablitydemand" maxlength="500" disabled>{{liablitydemand}}</textarea></td></tr><tr ng-if="otherreason !== \'undefined\'"><td>Other Reason (Please Specify)</td><td><textarea id="otherreason" data-ng-value="otherreason" maxlength="100" disabled>{{otherreason}}</textarea></td></tr></tbody></table></div><div class="modal-footer"><button type="button" class="btn btn-primary" data-dismiss="modal">Close</button></div></div></div></div>',
    };
});


//CR#18285 added new popup for core business activity
myApp.directive('coreactivityTable', function() {
    return {
        restrict: "E",
        controllerAs: 'dir',
        scope: {
            data: "=",
            callback: "&",
            submitTitle: "@",

        },

        template: '<style>#coreTable::-webkit-scrollbar {display: none;}#coreTable {overflow-y:scroll}</style><div class="modal fade" id="coreTable" tabindex="-1" role="dialog" aria-labelledby="exampleModalCenterTitle" aria-hidden="true"><div class="modal-dialog modal-lg" role="document"><div class="modal-content" ><div class="modal-header"><h4 class="modal-title text-center" style="color:#0b1e59" id="exampleModalCenterTitle">CORE BUSINESS SELECTION</h4></div><div class="modal-body"><style>#modal_table_id tr:nth-child(even) { background-color:#d2dee7;}#some_table_id:nth-child(even)  { background-color:#d2dee7;}#some_table_id:nth-child(odd)  { background-color:#f1f1f1;} #nested:nth-child(even)  { background-color:#d2dee7;}#nested:nth-child(odd)  { background-color:#f1f1f1;}  table, th, td {border: 1px solid white;padding: 5px; }thead{color:#fff}tr td:nth-child(3){text-align:center}table>thead>tr>th{text-align:left !important}</style><table class="table table-striped"><thead  class="navbar-default"><tr><th scope="col">S.No</th><th scope="col">Please Identity your Core business as&nbsp;<a data-toggle="modal" data-target="#myModal1"><i class="fa fa-info-circle fa-2x" style="color:black"></i></a></th><th scope="col">Only one selection is allowed</th></tr></thead><tbody id="some_table_id" data-ng-repeat="pare in data.data"><tr><td>{{$index + 1}}</td><td>{{pare.n}}</td><td><input type="radio" name="core" data-ng-model="data.coreData" data-ng-click="coreselectionData(pare.c)" id="{{pare.c}}" value="{{pare.c}}"><label for="{{pare.c}}"></label></td></tr><tr  data-ng-if="data.coreData==pare.c&&pare.data.length>0" data-ng-repeat="sub in pare.data" id="nested"><td>{{getLetter($index)}}</td><td>{{sub.n}}</td><td><input type="radio" name="core1" data-ng-model="data.subvalue" data-ng-click="coresubselectionData(sub.c)"  id="{{sub.c}}" value="{{sub.c}}"><label for="{{sub.c}}"></label></td></tr></tbody></table><div class="row"><div class="col-xs-12"><p style="text-decoration: underline;"><b>NOTES:</b></p></div></div><div class="row"><div class="col-xs-12" style="font-size:12px"><p>1. You can select only one core business activity.</p><p>2. In case all activities are applicable to you, kindly select your core business activity.</p><p>3. Others will include Work Contract and Other Miscellaneous items.</p><p>4. In order to understand the definitions of Manufacturer / Trader / Service Provider, you can click on “Information Button”.</p><p>5. Further if you want to change it in future you can do it by navigating MY PROFILE&gt;CORE BUSINESS ACTIVITY STATUS.</p></div></div></div><div class="modal-footer"><p class="err pull-left" data-ng-if="data.validation">Kindly select one core business activity</p><p class="err pull-left" data-ng-if="data.validationTrader">Kindly select one out of the Trader</p><button type="button" class="btn btn-primary" ng-click="selectedvalue(data.coreData,data.subvalue)">Submit</button></div></div>  </div></div><div class="modal" tabindex="-1" role="dialog" id="myModal1"><div class="modal-dialog modal-lg" role="document"><div class="modal-content" ><div class="modal-header"><h4 class="modal-title" style="color:#0b1e59">Meaning of Manufacturer,Trader and Service Provider</h4></div><div class="modal-body" style="padding:0px"><div class="row"><div class="col-xs-12"><table class="table table-striped"><tbody id="modal_table_id"><tr><td><strong>MANUFACTURER</strong></td> <td><p>A manufacturer is a registered person produces new products from raw materials and components using tools, equipment’s and machines and then sells them to the consumers, wholesalers, distributors, retailers or to the other manufacturers. A manufacturer may sell some more brought out items or may provide some ancillary services with his manufactured goods, but he would continue to be classified as manufacturer because it is the Primary Business Activity.</p></td></tr><tr><td><strong>TRADER</strong></td> <td><p>A trader is a registered person who engages in the buying and selling of goods. Traders have been further classified as - </p><p>• Wholesaler or Distributor</p><p>• Retailer </p><p>Retailer includes a registered person selling goods through e-commerce operators.</p></td></tr><tr><td><strong>SERVICE PROVIDER AND OTHERS</strong></td><td><p>A service provider is a registered person who provides service to a recipient of service and is neither a manufacturer nor a trader.</p><p>e.g. Banking service, IT service, works-contract service, agents, intermediaries, GTAs etc.</p></td></tr></tbody></table></div></div></div><div class="modal-footer"><button type="button" class="btn btn-secondary" data-dismiss="modal">Close</button></div></div></div></div>',
        link: function(scope, element, attrs) {

            scope.getLetter = function(index) {
                return String.fromCharCode(97 + index);
            }
            scope.coreselectionData = function(coreSelected) {
                scope.data.subvalue = null;
                scope.data.validation = false;
                scope.data.validationTrader = false;

            }
            scope.coresubselectionData = function(subSelected) {
                if (scope.data.subvalue) {
                    scope.data.validationTrader = false;
                    scope.data.validation = false;

                }
            }
            scope.selectedvalue = function(pareValue, subValue) {
                if (pareValue == undefined && subValue == undefined) {
                    scope.data.validation = true;
                    scope.data.validationTrader = false;
                } else if (pareValue && subValue == null) {
                    angular.forEach(scope.data.data, function(key, value) {
                        if (key.c == pareValue && key.data) {
                            scope.data.validation = false;
                            scope.data.validationTrader = true;
                        } else if (key.c == pareValue && key.data == undefined) {
                            scope.callback({
                                pareValue: pareValue,
                                subValue: subValue
                            });

                        }
                    })
                } else {
                    scope.data.validationTrader = false;
                    scope.data.validation = false;
                    scope.callback({
                        pareValue: pareValue,
                        subValue: subValue
                    });
                }
            }
        }
    };

});


myApp.directive('assignZero', function() {
    return {
        restrict: 'A',
        require: 'ngModel',
        link: function(scope, elem, attrs, ngModelCtrl) {
            elem.on('blur', function() {
                if (!elem.val()) {
                    elem.val('0');
                    ngModelCtrl.$setViewValue('0');
                }
            });
        }
    };
});

if (!String.prototype.repeat) {
    String.prototype.repeat = function(count) {
        if (this === null) {
            throw new TypeError('can\'t convert ' + this + ' to object');
        }
        var rpt = '',
            str = "" + this;
        count = +count;
        if (count !== count) {
            count = 0;
        }
        if (count < 0) {
            throw new RangeError('repeat count must be non-negative');
        }
        if (count === Infinity) {
            throw new RangeError('repeat count must be less than infinity');
        }
        count = Math.floor(count);
        if (str.length === 0 || count === 0) {
            return '';
        }
        // Ensuring count is a 31-bit integer allows us to heavily optimize the
        // main part. But anyway, most current (August 2014) browsers can't handle
        // strings 1 << 28 chars or longer, so:
        if (str.length * count >= 1 << 28) {
            throw new RangeError('repeat count must not overflow maximum string size');
        }

        for (;;) {
            if ((count & 1) === 1) {
                rpt += str;
            }
            count >>>= 1;
            if (count === 0) {
                break;
            }
            str += str;
        }
        // Could we try:
        // return Array(count + 1).join(this);
        return rpt;
    };
}


myApp.factory('utilFunctions', ["$q", "$log", "cache", "$rootScope", "$filter", function($q, $log, cache, $rootScope, $filter) {
    return {
        initCache: function() {
            /*var cversion = cache.get('version');
            if (cversion.length > 0) {
            	if (cversion !== version) {
            		cache.clearAll();
            	}
            } else {
            	cache.set("version", version, 10000000000);
            }*/
            cache.removeExpired();
        },
        initLanguage: function(module) {
            var default_lang, l;
            if (navigator.cookieEnabled) {
                if (cache.get(module + ($().getCookie("Lang") || 'en')).length === 0) {
                    $rootScope.$emit("setDefaultLanguage");
                } else {
                    return cache.get(module + ($().getCookie("Lang") || 'en'));
                }
            } else {
                default_lang = $rootScope.lang || "en";
                if ($rootScope.langStore && $rootScope.langStore[module + default_lang]) {
                    return $rootScope.langStore[module + default_lang] || [];
                }
            }
        },
        createDialogue: function(config) {
            $("confirm-dialogue,ceiling-dialogue,error-dialogue,success-dialogue,cnclout-dialogue,adhr-table,coreactivity-table,adhr-refund-table,financial-yr-table,turnovr-warn-popup,preview-turnover,final-turnover,view-first-submit,final-approved-turnover").remove();
            $(".modal-backdrop").remove();
            $("body").css("padding-right", "0").removeClass("modal-open");
            switch (config.type) {
                case 'Warning':
                    return ("<confirm-dialogue data-title='" + config.title + "' data-message='" + config.message + "' data-callback=\"" + config.callback + "()\" data-ok-title='" + config.ok_btn_title + "' data-cancel-title='" + config.cancel_btn_title + "' data-cancelcallback=\"" + config.cancelcallback + "()\"></confirm-dialogue>");
                case 'WarningWithNoCancelBtn':
                    return ("<ceiling-dialogue data-title='" + config.title + "' data-message='" + config.message + "' data-callback=\"" + config.callback + "()\" data-ok-title='" + config.ok_btn_title + "'></ceiling-dialogue>");
                case 'Logout':
                    return ("<cnclout-dialogue data-title='" + config.title + "' data-message='" + config.message + "' data-callback=\"" + config.callback + "()\" data-ok-title='" + config.ok_btn_title + "'></cnclout-dialogue>");
                case 'Error':
                    return ("<error-dialogue data-title='" + config.title + "' data-message='" + config.message + "' data-cancel-title='" + config.cancel_btn_title + "'></error-dialogue>");
                case 'Success':
                    return ("<success-dialogue data-title='" + config.title + "' data-message='" + config.message + "'></success-dialogue>");
                case 'fileamendment':
                    return ("<bank-dialogue data-title='" + config.title + "' data-message='" + config.message + "' data-submsg = '" + config.submsg + "' data-callback=\"" + config.callback + "()\" data-ok-title='" + config.ok_btn_title + "' data-viewskipbtn ='" + config.viewskipbtn + "'></bank-dialogue>");
                case 'Adhrtable':
                    return ("<adhr-table  data-data ='" + JSON.stringify(config.data) + "'data-callback=\"" + config.callback + "()\" data-sendvfyreqbtn-title='" + config.sendvfyreqbtnTitle + "' data-rmdbtn-title='" + config.rmdbtnTitle + "' data-adhrheadingmsg='" + config.adhrheadingmsg + "' data-rmdbtnviewvalue='" + config.rmdbtnviewvalue + "'data-getadhrsts=\"" + config.getadhrsts + "()\" data-cancelcallback=\"" + config.cancelcallback + "()\"></adhr-table>");
                case 'coreactivitytable':
                    return ("<coreactivity-table  data-data ='" + JSON.stringify(config.data) + "' data-callback=\"" + config.callback + "()\"  data-submit-title='" + config.submitTitle + "'></coreactivity-table>");
                case 'AdhrRefundtable':
                    return ("<adhr-refund-table data-data ='" + JSON.stringify(config.data) + "'data-callback=\"" + config.callback + "()\" data-refund-text='" + config.refundText + "' data-sendvfyreqbtn-title='" + config.sendvfyreqbtnTitle + "' data-rmdbtn-title='" + config.rmdbtnTitle + "'data-getadhrsts=\"" + config.getadhrsts + "()\" data-cancelcallback=\"" + config.cancelcallback + "()\"></adhr-refund-table>");
                case 'compWithDraw':
                    /* CR#18614 code changes */
                    return ("<comp-dialogue data-message='" + config.message + "' data-callback=\"" + config.callback + "()\"></comp-dialogue>");
                    //CR#19321 -AATO
                case 'financialYrTable':
                    return ("<financial-yr-table  data-data ='" + JSON.stringify(config.data) + "' data-callback=\"" + config.callback + "()\"  data-submit-title='" + config.ok_btn_title + "'></financial-yr-table>");
                case 'turnovrWarnPopup':
                    return ("<turnovr-warn-popup  data-data ='" + JSON.stringify(config.data) + "' data-callback=\"" + config.callback + "()\"  data-submit-title='" + config.ok_btn_title + "'></turnovr-warn-popup>");
                case 'previewTurnover':
                    return ("<preview-turnover data-data ='" + JSON.stringify(config.data) + "' data-callback=\"" + config.callback + "()\"  data-submit-title='" + config.ok_btn_title + "'></preview-turnover>");
                case 'finalTurnover':
                    return ("<final-turnover data-data ='" + JSON.stringify(config.data) + "' data-callback=\"" + config.callback + "()\"  data-submit-title='" + config.ok_btn_title + "'></final-turnover>");
                case 'viewFirstSubmit':
                    return ("<view-first-submit data-data ='" + JSON.stringify(config.data) + "' data-callback=\"" + config.callback + "()\"  data-submit-title='" + config.ok_btn_title + "'></view-first-submit>");
                case 'finalApprovedTurnover':
                    return ("<final-approved-turnover data-data ='" + JSON.stringify(config.data) + "' data-callback=\"" + config.callback + "()\"  data-submit-title='" + config.ok_btn_title + "'></final-approved-turnover>");
                case 'caNumpop':
                    return ("<ca-numpop  data-data ='" + JSON.stringify(config.data) + "'data-callback=\"" + config.callback + "()\" data-sendvfyreqbtn-title='" + config.sendvfyreqbtnTitle + "' data-rmdbtn-title='" + config.rmdbtnTitle + "' data-adhrheadingmsg='" + config.adhrheadingmsg + "'data-getadhrsts=\"" + config.getadhrsts + "()\" data-cancelcallback=\"" + config.cancelcallback + "()\"></ca-numpop>");
                case 'anxVpop':
                    return ("<anx-vpop  data-data ='" + JSON.stringify(config.data) + "'data-callback=\"" + config.callback + "()\" data-sendvfyreqbtn-title='" + config.sendvfyreqbtnTitle + "' data-rmdbtn-title='" + config.rmdbtnTitle + "' data-anxvheadingmsg1='" + config.anxvheadingmsg1 + "' data-anxvheadingmsg2='" + config.anxvheadingmsg2 + "' data-cancelcallback=\"" + config.cancelcallback + "()\"></anx-vpop>");
                case 'reasonRectficationTable':
                    return ("<reason-rectfication-table data-accidentalslip ='" + config.accidentalslip + "' data-liablitydemand ='" + config.liablitydemand + "' data-otherreason ='" + config.otherreason + "'></reason-rectfication-table>");
                case 'enableComppop':
                    return ("<enable-comppop  data-data ='" + JSON.stringify(config.data) + "'data-callback=\"" + config.callback + "()\" data-sendvfyreqbtn-title='" + config.sendvfyreqbtnTitle + "' data-rmdbtn-title='" + config.rmdbtnTitle + "' data-adhrheadingmsg='" + config.adhrheadingmsg + "'data-getadhrsts=\"" + config.getadhrsts + "()\" data-cancelcallback=\"" + config.cancelcallback + "()\"></ca-numpop>");
                case 'revokeAuth':
                    return ("<revoke-auth-dialogue data-title='" + config.title + "' data-message='" + config.message + "' data-callback=\"" + config.callback + "()\" data-ok-title='" + config.ok_btn_title + "' data-cancel-title='" + config.cancel_btn_title + "' data-input-model=\"" + (config.inputModel || 'revokeAuthValue') + "\"></revoke-auth-dialogue>");
            }

        },
        _destroyDialogue: function() {
            var x = $("confirm-dialogue,error-dialogue,success-dialogue,cnclout-dialogue,ceiling-dialogue,revoke-auth-dialogue").find(".modal");
            if (x.length > 0) {
                $('#myModal').on('hidden', function() {
                    x.parent().remove();
                    $(".modal-backdrop").remove();
                });
                x.modal('hide');
            }
        },
        createAlert: function(config) {
            return ("<alert-message data-title='" + config.title + "' data-type='" + config.type + "' data-message='" + config.message + "' ></alert-message>");
        },
        createDeleteDialogue: function(config) {
            return ("<delete-dialogue data-warning-title='" + config.warning.title + "' data-success-title='" + config.success.title +
                "' data-error-title='" + config.error.title + "'data-warning-message='" + config.warning.message +
                "data-success-message='" + config.success.message + "' data-error-message='" + config.error.message + "'" +
                "' data-success-callback=\"" + config.callback + "()\" data-error-callback=\"" + config.callback + "()\" " +
                "data-warning-callback=\"" + config.callback + "()\" data-warning-ok-title='" + config.warning.ok_btn_title +
                "' data-warning-cancel-title='" + config.warning.cancel_btn_title + "'></delete-dialogue>");
        },
        maskString: function(str, type, length) {
            if (str === undefined) {
                return false;
            }
            if (!length) {
                length = str.length;
            }
            if (str && str !== undefined && str.length >= length) {
                var strlength = str.length,
                    masklength = length,
                    unmasklength = strlength - length,
                    returnStr;
                if (type === 'prepend') {
                    returnStr = (str.replace(RegExp('^([^~,]{' + masklength + '})([^~,]{' + unmasklength + '})$'),
                        "x".repeat(masklength) + "$2"));
                } else if (type === 'append') {
                    returnStr = (str.replace(RegExp('^([^~,]{' + unmasklength + '})([^~,]{' + masklength + '})$'), "$1" + "x".repeat(masklength)));
                }

                return returnStr;
            }
        },
        emSignerConn: function(port) {
            var deferred = $q.defer(),
                conn;
            if (conn) {
                conn.close();
            }
            try {
                conn = new WebSocket("wss://127.0.0.1:" + port.trim());
                conn.onerror = function() {
                    $log.debug("Call Err:" + port);
                    deferred.reject({
                        "status": "404",
                        "error": "Connection Failed"
                    });
                    return deferred.promise;
                };
                conn.onmessage = function(e) {
                    var upgraded_em_version = "2.8";
                    var current_em_version = "3.3";
                    var em_data = e.data.split("\n"),
                        verfy_length = 0;
                    $.map(em_data, function(i) {
                        var xd = i.split("=");
                        if (xd.length > 0) {
                            if ((xd[0].trim() == "version" && (xd[1].trim() == $().getConstant("LATEST_EM_VERSION") || (xd[1].trim() == upgraded_em_version) || (xd[1].trim() == current_em_version))) || (xd[0].trim() == "ID" && (xd[1].trim() == $().getConstant("EM_ENTY_ID") || xd[1].trim() == "GSTSignerConnected"))) {
                                verfy_length++;
                            }
                        }
                    });
                    if (verfy_length == 2) {
                        deferred.resolve(conn);
                    } else {
                        //conn.close();
                        deferred.resolve({
                            "status": "500",
                            "error": "Please install and use correct version of emSigner"
                        });
                    }
                    //deferred.resolve(conn);
                };
                conn.onopen = function() {
                    $log.debug("Call Opened:" + port);
                    deferred.resolve(conn);
                    //$log.log(conn);
                };
            } catch (e) {
                deferred.reject({
                    "status": "404",
                    "error": "Connection Failed",
                    "port": port
                });
            }
            return deferred.promise;
        },
        connectEmsigner: function() {
            //var connPorts = [1645, 8080, 1812, 2083, 2948], conn, retVar, deferred = $q.defer(), ccount = 0, utilFun = this;
            var connPorts = $().getConstant("EM_PORTS").split(","),
                conn, retVar, deferred = $q.defer(),
                ccount = 0,
                utilFun = this,
                wrong_em;

            function connect() {
                //console.log("connecting.." + connPorts[ccount]);
                conn = utilFun.emSignerConn(connPorts[ccount]);
                conn.then(function(data) {
                    ccount++;
                    if (data.status && data.status == "500" && ccount < connPorts.length) {
                        connect();
                        wrong_em = data;
                    } else {
                        deferred.resolve(data);
                    }
                }, function(err) {
                    ccount++;
                    if (ccount < connPorts.length) {
                        connect();
                    } else {
                        if (!wrong_em) {
                            deferred.reject(err);
                        } else {
                            deferred.reject(wrong_em);
                        }

                    }
                });
            }
            connect();
            /*$.map(connPorts, function (port) {
				conn = null;
                conn = utilFun.emSignerConn(port);
                conn.then(function (data) {
                    if (retVar) {
						return false;
					}
                    retVar = true;
                    deferred.resolve(data);
                }, function (err) {
                    deferred.reject(err);
                });
                return false;
            });*/
            return (deferred.promise);
        },
        generateEntityId: function(array) {
            if (!array) {
                array = [];
            }
            var y = Math.max.apply(Math, array.map(function(o) {
                return o.eid;
            }));
            if (parseInt(y)) {
                y = y + 1;
            } else {
                y = 1;
            }
            if (($filter('ordinal')(array, 'eid', y)).length > 0) {
                return utilFun.generateEntityId(array);
            } else {
                return y;
            }
        }
    };
}]);

/* common controllers */
myApp.controller("transctrl", transctrl);
//myApp.controller("accessctrl", accessctrl);

transctrl.$inject = ['$scope', '$location', '$rootScope', 'translationSrv', 'utilFunctions', 'cache', 'ajax', '$route', 'breadcrumbs', "$compile", "$window"];

function transctrl($scope, $location, $rootScope, translationSrv, utilFunctions, cache, ajax, $route, breadcrumbs, $compile, $window) {
    this.module = '';
    var msrFlag = false;
    // isMSR travels as a parent-domain cookie (not localStorage); kept (not cleared) so refresh still sees it.
    // re-evaluated on every navigation (incl. browser back/forward) so it never gets stuck stale
    try {
        msrFlag = $().getCookie('isMSR') === 'true';
    } catch (e) {}
    $rootScope.isMSR = !!($route.current && $route.current.$$route && $route.current.$$route.isMSR) || msrFlag;
    $scope.isMSR = $rootScope.isMSR;
    $rootScope.$on('$routeChangeSuccess', function(event, current) {
        if ($route.current && $route.current.$$route && $route.current.$$route.bc) {
            breadcrumbs.setBreadcrumbs($route.current.$$route.bc);
        }
        $rootScope.path = $location.path();
    });
    $rootScope.$on('$routeChangeError', function(event, current) {
        $window.location.href = "error/notfound";
    });
    $rootScope.$on("setDefaultLanguage", function() {
        $scope.selectLang('en');
    });
    // CR 29179-A Breadcrumbs changes Start
    $rootScope.$on("showOptinBC", function(event, mass) {
        if (mass && mass.showOptinBC) {
            $scope.showOptinBC = mass.showOptinBC;
            if (mass.showDownloadAnnexure != null && mass.showDownloadAnnexure != undefined) {
                $scope.showDownloadAnnexure = mass.showDownloadAnnexure;
            }
        } else {
            $scope.showOptinBC = false;
        }
    });
    // CR 29179-A Breadcrumbs changes End
    $scope.init = function(module) {
        var langinStore;
        this.module = module;
        if (navigator.cookieEnabled) {
            //cookies and local storage enabled
            langinStore = cache.get('languages') || [];
            if (!langinStore || langinStore.length === 0) {
                $scope.loadLang();
            } else {
                $scope.languages = langinStore;
                if ($().getCookie("Lang") !== '') {
                    //if(cache.get('lang') && cache.get('lang').length !== 0) {
                    //$scope.selectLang(cache.get('lang'));
                    $scope.selectLang($().getCookie("Lang"));
                } else {
                    $scope.selectLang('en');
                }
            }
        } else {
            //cookies and local storage disabled
            if (!$rootScope.languages || $rootScope.languages === 0) {
                $scope.loadLang();
            } else {
                $scope.languages = $rootScope.languages;
                //if($rootScope.lang && $rootScope.lang !== '') {
                if ($().getCookie("Lang") !== '') {
                    $scope.selectLang($().getCookie("Lang"));
                    //$scope.selectLang($rootScope.lang);
                } else {
                    $scope.selectLang('en');
                }
            }
        }

    };
    $scope.loadLang = function() {
        ajax.get("/lang/languages.json")
            .then(function(data) {
                $scope.languages = data.language;
                if (navigator.cookieEnabled) {
                    cache.set('languages', data.language);
                } else {
                    $rootScope.languages = data.language;
                }

                $scope.selectLang('en');
            }, function(err) {
                $window.location.href = "error/system";
            });
    };

    $scope.getLangTitle = function(ls, code) {
        var i;
        for (i in ls) {
            if (ls.hasOwnProperty(i)) {
                if (ls[i].cd.toString() === code.toString()) {
                    return ls[i].nm;
                }
            }
        }
        return 'English';
    };
    $scope.selectLang = function(lang) {
        var linStore, module, lstrore;
        if (navigator.cookieEnabled) {

            linStore = cache.get(this.module + lang) || [];

            if (linStore.length === 0 || !linStore) {
                module = this.module;
                translationSrv.getTranslation(lang, module).then(function(d) {
                    if (d && d !== '' && d !== undefined) {
                        $scope.selectedLang = $scope.getLangTitle(cache.get("languages"), lang);
                        $scope.trans = d;
                        cache.set(module + lang, d);
                        $().setCookie("Lang", lang, 150);
                        $rootScope.$emit("LangChanged", {
                            "selectedLang": $scope.selectedLang
                        });
                    } else {
                        var conf = utilFunctions.createDialogue({
                            "type": "Error",
                            "title": "Error",
                            "message": "Unable to translate, Please try after sometime.",
                            "cancel_btn_title": "close"
                        });
                        $('body').append($compile(conf)($scope));
                        $("#errorDlg").modal('show');
                    }

                }, function(err) {
                    $window.location.href = "error/system";
                });
            } else {
                $scope.selectedLang = $scope.getLangTitle(cache.get("languages"), lang);
                $scope.trans = linStore;
                $().setCookie("Lang", lang, 150);
                $rootScope.$emit("LangChanged", {
                    "selectedLang": $scope.selectedLang
                });
            }
        } else {
            $rootScope.lang = lang;
            //linStore = cache.get(this.module + lang) || []
            if ($rootScope.langStore && $rootScope.langStore.length !== 0 && $rootScope.langStore.indexOf(this.module + lang)) {
                $scope.selectedLang = $scope.getLangTitle($rootScope.languages, lang);
                $scope.trans = $rootScope.langStore[this.module + lang];
                $rootScope.$emit("LangChanged", {
                    "selectedLang": $scope.selectedLang
                });
            } else {
                lstrore = this.module + lang;
                $rootScope.langStore = [];
                translationSrv.getTranslation(lang, this.module).then(function(d) {
                    if (d && d !== '' && d !== undefined) {
                        $scope.trans = d;
                        $scope.selectedLang = $scope.getLangTitle($rootScope.languages, lang);
                        $rootScope.langStore[lstrore] = d;
                        $rootScope.$emit("LangChanged", {
                            "selectedLang": $scope.selectedLang
                        });
                    } else {
                        var conf = utilFunctions.createDialogue({
                            "type": "Error",
                            "title": "Error",
                            "message": "Unable to translate, Please try after sometime.",
                            "cancel_btn_title": "close"
                        });
                        $('body').append($compile(conf)($scope));
                        $("#errorDlg").modal('show');
                    }
                }, function(err) {

                    $window.location.href = "error/system";
                });
            }
        }


    };
}

myApp.service('translationSrv', ["$http", function($http) {
    this.getTranslation = function(lang, path) {
        var languageFilePath = '/lang/' + path + '/translation-' + lang + '.json';
        return $http.get(languageFilePath).then(function(response) {
            return response.data;
        });
    };
}]);

myApp.factory('breadcrumbs', function() {
    var breadcrumbs = [],
        breadcrumbsService = {};
    breadcrumbsService.getAll = function() {
        return breadcrumbs;
    };
    breadcrumbsService.getFirst = function() {
        return breadcrumbs[0] || {};
    };
    breadcrumbsService.setBreadcrumbs = function(breadcrumb) {
        breadcrumbs = breadcrumb;
    };
    return breadcrumbsService;
});
myApp.controller('crumbCtrl', ['$scope', 'breadcrumbs', function($scope, breadcrumbs) {
    $scope.breadcrumbs = breadcrumbs;
}]);
myApp.directive('breadcrumb', function() {
    return {
        restrict: "A",
        //templateUrl: "/templates/breadcrumb.html",
        template: '<ol class="breadcrumb" data-ng-controller="crumbCtrl"><li><a target="{{target}}" href="{{path}}" data-ng-bind="name"></a></li><li data-ng-repeat="breadcrumb in breadcrumbs.getAll()"><ng-switch on="$last"> <span ng-switch-when="true">{{breadcrumb.n}}</span> <span ng-switch-default><a ng-attr-target="{{(breadcrumb.t === true) ? undefined : \'_self\'}}" href="/{{breadcrumb.u}}" data-ng-bind="breadcrumb.n"></a></span> </ng-switch></li></ol>',
        scope: {
            path: "@",
            name: "@",
            target: "@"
        }
    };
});
myApp.directive('err', function() {
    return {
        restrict: "E",
        //template : '<div class="alert mar-t-10 alert-{{type}}"><strong>{{head}}!</strong> {{message}}.</div>',
        template: '<div id="myModal" class="modal fade" role="dialog"><div class="modal-dialog"><div class="modal-content"><div class="modal-header">                       <button type="button" class="close" data-dismiss="modal">&times;</button><h4 class="modal-title">{{type}}</h4></div><div                                class="modal-body"><p>{{message}}</p></div><div class="modal-footer"><button type="button" class="btn btn-default" data-dismiss="modal">Close</button></div></div></div></div>',
        scope: {
            message: "@",
            type: "@"
        },
        link: function(scope, element, attr) {

        }
    };
});
myApp.factory('httpTimeout', function() {
    return {
        'request': function(config) {
            config.timeout = 20000;
            return config;
        }
    };
});
myApp.factory('httpLoader', function() {
    var pendingReqs = 0;
    return {
        add: function(url) {
            pendingReqs += 1;
        },
        sub: function(url) {
            pendingReqs -= 1;
        },
        pending: function() {
            return pendingReqs;
        }
    };
});

myApp.factory('httpInterceptor', ['$q', 'httpLoader', function($q, httpLoader) {
    return {
        request: function(request) {
            if (request.beforeSend) {
                request.beforeSend();
            }

            httpLoader.add();
            return request;
        },
        response: function(response) {
            if (response.config.complete) {
                response.config.complete(response);
            }

            httpLoader.sub();
            return response;
        },
        responseError: function(rejection) {
            httpLoader.sub();
            if (!rejection.config.url.endsWith(".html")) {
                if (rejection.status === 403) {
                    $().resetDigest();
                    location.href = "error/accessdenied";
                } else if (rejection.status === 401) {
                    $().resetDigest();
                    location.href = "error/accessdenied?twoTab=TAB";
                }
            } else {
                rejection.data = '<div><p>Unable to load template</p></div>';
                return rejection;
            }

            return $q.reject(rejection);
        }
    };
}]);

myApp.run(["$locale", function($locale) {
    $locale.NUMBER_FORMATS.PATTERNS[1].gSize = 2;
    $locale.NUMBER_FORMATS.PATTERNS[0].gSize = 2;
}]);
myApp.run(["$rootScope", "ngProgressFactory", "ajax", "$route", function($rootScope, ngProgressFactory, ajax, $route) {
    $rootScope.progressbar = ngProgressFactory.createInstance();
    $rootScope.$on('$routeChangeStart', function(event) {
        if (window.location.href.indexOf("/auth") > 0) {
            ajax.isAuthorized();
        }
        $rootScope.progressbar.start();
        $().blockPage(true);
    });

    $rootScope.$on('$routeChangeSuccess', function() {
        if ($route.current && $route.current.$$route && $route.current.$$route.title) {
            document.title = $route.current.$$route.title;
        }
        $rootScope.progressbar.complete();
        $().blockPage(false);
        setTimeout(function() {
            /*$().digestInit();*/
            $().setExtLinks();
            $().reposFooter();
        }, 1000);

        $(".navbar-collapse").removeClass("in");
    });
    $rootScope.$on('$routeChangeError', function() {
        $rootScope.progressbar.complete();
        $(".navbar-collapse").removeClass("in");
    });
    $rootScope.$on('$viewContentLoaded', function(event) {
        console.log("View loaded");
    });
    $rootScope.$on('$includeContentLoaded', function(event, url) {
        /*if(url.split("/").pop() == "footer.html"){
        	$rootScope.footerLoaded = true;
        }
        if(url.split("/").pop() == "menu.html"){
        	$rootScope.menuLoaded = true;
        }
        if($rootScope.menuLoaded && $rootScope.footerLoaded) {
        	$().blockPage(false);
        }*/
    });
    if (window.constants && Object.keys(window.constants).length > 0) {
        $.each(window.constants, function(key, value) {
            $().setConstant(key, value);
        });
    }
}]);
myApp.directive('selectPicker', ['$parse', function($parse) {
    return {
        restrict: 'A',
        require: '?ngModel',
        priority: 10,
        compile: function(tElement, tAttrs, transclude) {
            tElement.selectpicker({
                "iconBase": "fa",
                "tickIcon": "fa-check",
                "showTick": true,
                "style": "btn-dflt form-control"
            });
            tElement.selectpicker('refresh');
            return function(scope, element, attrs, ngModel) {
                if (!ngModel) return;
                scope.$watch(attrs.ngModel, function(newVal, oldVal) {
                    scope.$evalAsync(function() {
                        element.val(newVal);
                        element.selectpicker('refresh');
                    });
                });
                ngModel.$render = function() {
                    scope.$evalAsync(function() {
                        element.selectpicker('refresh');
                    });
                }
            };
        }

    };
}]);
myApp.directive('photoModel', ['ajax', '$q', '$parse', 'cameraAPI', function(ajax, $q, $parse, cameraAPI) {
    function link(scope, element, attrs) {
        scope.setErr = function(msg) {
            scope.err = msg;
        };
        scope.openCamera = function() {
            scope.captured = false;
            scope.videoStreams = {};
            scope.setErr("Connecting to device..");
            var stream = cameraAPI.openCamera('video' + scope.id, 'canvas' + scope.id);
            stream.then(function(stream) {
                scope.openedCamera = true;
                scope.videoStreams[scope.name] = stream;
                scope.setErr("");
            }, function(err) {
                scope.setErr(err.error);
            });
        };
        scope.captureCamera = function() {
            scope.captured = true;
            var videoObj = document.getElementById('video' + scope.id),
                canvas = document.getElementById('canvas' + scope.id),
                context = canvas.getContext("2d");
            context.drawImage(videoObj, 0, 0, 240, 200);
            cameraAPI.closeCamera(scope.videoStreams[scope.name]);
            delete scope.videoStreams[scope.name];
        };
        scope.tryagain = function() {
            scope.openCamera();
        };
        scope.closeCanvas = function() {
            scope.captured = false;
        };
        scope.upload = function() {
            scope.uploadImg().then(function(resp) {
                scope.closeCanvas();
                scope.callback({
                    'resp': resp
                });
            }, function(err) {
                scope.setErr(err.error);
            });

        }
        scope.uploadImg = function() {
            var canvas = document.getElementById('canvas' + scope.id),
                file = canvas.toDataURL("image/jpeg"),
                formdata = {},
                deferred = $q.defer();
            formdata.upfile = file;
            formdata.applnid = scope.applId;
            formdata.ty = scope.docType;

            ajax.post("/document/b64", formdata, {}, function() {
                scope.setErr("Uploading..");
            }, function() {}).then(function(data) {
                deferred.resolve(data);
            }, function(err) {
                deferred.reject({
                    "error": "Error occured in uploading image, try again"
                });
            });
            return deferred.promise;
        }
    }
    return {
        restrict: 'E',
        scope: {
            callback: '&',
            id: '@',
            name: '@',
            applId: '@',
            docType: '@'
        },
        template: function(attrs) {
            var output = "<div class='col-xs-12 text-center'>" + "<button ng-click='openCamera()' title='Take Picture' type='button' class='btn btn-primary' data-ng-if='(videoStreams | numkeys).length == 0 && !captured'><i class='fa fa-camera'></i> Take Picture</button>" + "<p data-ng-if='(videoStreams | numkeys).length == 0 && !captured'><span class='fa fa-info-circle'>You can use your device camera to take selfie photograph.</span></p><video id='video{{id}}' name='{{name}}' width='240' height='200' autoplay data-ng-show = '(videoStreams | numkeys).length > 0 && !captured'></video>" + "<canvas id='canvas{{id}}' width='240' height='200' data-ng-show='captured'></canvas></div><div class='col-xs-12 text-center'>" + "<button class='btn btn-primary' ng-click='captureCamera()' type='button' data-ng-show='!captured && (videoStreams | numkeys).length > 0'>Capture</button>" + "<button type='button' ng-click='tryagain()' class='btn btn-primary' data-ng-show='captured'>Try Again</button>" + "<button type='button' ng-click='upload()' data-ng-show='captured' class='btn btn-primary'>Upload</button>" + "<p class='err' data-ng-bind='err'></p></div>";
            return output;
        },
        compile: function(ele) {
            return link;
        }
    };
}]);
myApp.directive('customSelect', ['ajax', '$http', '$compile', function(ajax, $http, $compile) {

    return {
        restrict: "E",
        scope: {
            id: "@",
            selectmodel: "=",
            name: "@",
            dptype: "@",
            placeholder: "@",
            options: "=",
            optntype: "@",
            optRemoteUrl: "@",
            callback: "&",
        },
        template: '<select data-ng-model="selectmodel" class="form-control" id={{id}} name={{name}} data-ng-options="data.c as data.n for data in selectedItemList" data-ng-change="sendData(this.selectmodel)" data-ng-if="singleLocalSel" ></select>' +

            '<select data-ng-model="selectmodel" class="form-control" id={{id}} name={{name}} data-ng-options="data.c as data.n for data in selectedItemList" data-ng-change="sendData(this.selectmodel)" data-ng-if="singleRemoteSel"></select>' +

            '<div data-ng-if="multiSelLocalFlag"><dl class="multiselect"><dt><a href="#" class="statelisterr"><input data-ng-model="selectmodel" class="form-control pad-r-0 hida " type="text" data-ng-click="sliding()" data-ng-change="typeSelectFilter()" placeholder="Select"/><button type="button" id="caret" data-ng-click = "sliding()"> &#9660;</button><p class="multiSel"></p></a></dt><dd><div class="mutliSelect" id="multiSel" ng-show="showList"><div class="multiselect-content"><ul><li data-ng-repeat="data in options | filter:selectmodel " ><label class="reg bigchecklabel"><input type="checkbox" ng-checked="selectedItemList.indexOf(data) > -1" class="bigcheckbox" id="{{data.c}}" data-ng-click="multiSelectVals(data)" value={{data.c}}/> {{data.n}}</label></li></ul></div></div></dd></dl>                    <br><br>     <div class="row pad-t-20"><span class="stateselected" data-ng-repeat="data in selectedItemList">{{data.n}} <span class="statecancel" data-ng-click="removeMultiSelRem(data)">X</span></span></div></div>' +

            '<div data-ng-if="multiSelRemoteFlag"><dl class="multiselect"><dt><a href="#" class="statelisterr"><input data-ng-model="selectmodel" class="form-control pad-r-0 hida " type="text" data-ng-click="sliding()" placeholder="Select" data-ng-change="typeSelectFilter()" /><button type="button" id="caret" data-ng-click = "sliding()"> &#9660;</button><p class="multiSel"></p></a></dt><dd><div class="mutliSelect" id="multiSel" ng-show="showList"><div class="multiselect-content"><ul><li id="selListDir" data-ng-repeat="data in optionsRemMulti | filter:selectmodel" ><label class="reg bigchecklabel"><input type="checkbox" ng-checked="selectedItemList.indexOf(data) > -1"  class="bigcheckbox" id="{{data.c}}" data-ng-click="multiSelectVals(data)" value={{data.c}}/> {{data.n}}</label></li></ul></div></div></dd></dl>                   <br><br>      <div class="row pad-t-20"><span class="stateselected" data-ng-repeat="data in selectedItemList">{{data.n}} <span class="statecancel" data-ng-click="removeMultiSelRem(data)">X</span></span></div></div>',


        link: function(scope, element, attrs) {

            $(document).bind('click', function(e) {
                var $clicked = $(e.target);
                if (!$clicked.parents().hasClass("multiselect")) {
                    console.log("in");
                    $(".multiselect dd ul").hide();
                    scope.showList = false;
                } else {
                    $(".multiselect dd ul").show();
                    //                    scope.showList = true;
                }
            });

            scope.selectedItemList = [];
            scope.multiSelLocalFlag = false;
            scope.multiSelRemoteFlag = false;
            scope.singleRemoteSel = false;
            scope.singleLocalSel = false;
            scope.showList = false;
            //to toggle display of list in multi select
            scope.sliding = function() {
                scope.showList = !scope.showList;
            };
            // to show list when user is typing
            scope.typeSelectFilter = function() {
                scope.showList = true;
            };
            scope.sendData = function(object) {
                for (var i = 0; i < scope.selectedItemList.length; i++) {
                    if (scope.selectedItemList[i].c === object) {
                        scope.callback({
                            objectList: scope.selectedItemList[i]
                        });
                        break;
                    }
                }
            };
            // remove values when clicked on span and uncheck checkbox value in list 
            scope.removeMultiSelRem = function(object) {
                angular.forEach(scope.selectedItemList, function(item, key) {
                    if (item.c == object.c) {
                        $("#" + item.c).prop("checked", false);
                    }
                });
                var index = scope.selectedItemList.indexOf(object);
                scope.selectedItemList.splice(index, 1);
                scope.callback({
                    objectList: scope.selectedItemList
                });
            };

            // store checked values function
            scope.multiSelectVals = function(object) {
                var index = scope.selectedItemList.indexOf(object);
                if (index !== -1) {
                    scope.selectedItemList.splice(index, 1);
                } else {
                    scope.selectedItemList.push(object);
                }
                scope.callback({
                    objectList: scope.selectedItemList
                });
            };


            if (attrs.dptype == "single") {
                if (attrs.optntype == "local") {
                    scope.selectedItemList = scope.options;
                    scope.singleLocalSel = true;
                } else if (attrs.optntype == "remote") {
                    ajax.get(attrs.optRemoteUrl).then(function(response) {
                        scope.selectedItemList = response.data;
                        scope.singleRemoteSel = true;
                    }, function(err) {
                        console.log(err);
                    });
                }
            } else if (attrs.dptype == "multiselect") {
                if (attrs.optntype == "local") {
                    scope.multiSelLocalFlag = true;
                } else if (attrs.optntype == "remote") {
                    ajax.get(attrs.optRemoteUrl).then(function(response) {
                        scope.optionsRemMulti = response.data;
                        scope.multiSelRemoteFlag = true;
                    }, function(err) {
                        console.log(err);
                    });
                }
            }
        }
    };

}]);
myApp.directive('customSelectMfy', ['ajax', '$http', '$compile', 'shareData', function(ajax, $http, $compile, shareData) {

    return {
        restrict: "E",
        scope: {
            id: "@",
            selectmodel: "=",
            name: "@",
            dptype: "@",
            placeholder: "@",
            options: "=",
            optntype: "@",
            optRemoteUrl: "@",
            callback: "&",
        },
        template: '<select data-ng-model="selectmodel" class="form-control" id={{id}} name={{name}} data-ng-options="data for data in selectedItemList" data-ng-change="sendData(this.selectmodel)" data-ng-if="singleLocalSel" ><option style="display:none" value="">Select</option></select>' +

            '<select data-ng-model="selectmodel" class="form-control" id={{id}} name={{name}} data-ng-options="data for data in selectedItemList" data-ng-change="sendData(this.selectmodel)" data-ng-if="singleRemoteSel">data-ng-show="singleLocalSel" ><option style="display:none" value="">Select</option></select>' +

            '<div data-ng-if="multiSelLocalFlag"><dl class="multiselect"><dt><a href="#" class="statelisterr"><input data-ng-model="selectmodel" class="form-control pad-r-0 hida " type="text" data-ng-click="sliding()" data-ng-change="typeSelectFilter()" placeholder="Select"/><button type="button" id="caret" data-ng-click = "sliding()"> &#9660;</button><p class="multiSel"></p></a></dt><dd><div class="mutliSelect" id="multiSel" ng-show="showList"><div class="multiselect-content"><ul><li data-ng-repeat="data in options" ><label class="reg bigchecklabel"><input type="checkbox" ng-checked="selectedItemList.indexOf(data) > -1" class="bigcheckbox" id="{{data}}" data-ng-click="multiSelectVals(data)" ng-disabled ="data.f" value={{data}}/> {{data}}</label></li></ul></div></div></dd></dl>                    <br><br>     <div class="row pad-t-20" style="margin-left:0px"><p ng-show="selectedItemList.length > 0"><em><b>Selected Items:</b></em></p><span class="stateselected" data-ng-repeat="data in selectedItemList">{{data}} <span class="statecancel" data-ng-click="removeMultiSelRem(data)">X</span></span></div></div>' +

            '<div data-ng-if="multiSelRemoteFlag"><dl class="multiselect"><dt><a href="#" class="statelisterr"><input data-ng-model="selectmodel" class="form-control pad-r-0 hida " type="text" data-ng-click="sliding()" placeholder="Select" data-ng-change="typeSelectFilter()" /><button type="button" id="caret" data-ng-click = "sliding()"> &#9660;</button><p class="multiSel"></p></a></dt><dd><div class="mutliSelect" id="multiSel" ng-show="showList"><div class="multiselect-content"><ul><li id="selListDir" data-ng-repeat="data in optionsRemMulti | filter:selectmodel" ><label class="reg bigchecklabel"><input type="checkbox" ng-checked="selectedItemList.indexOf(data) > -1"  class="bigcheckbox" id="{{data.c}}" data-ng-click="multiSelectVals(data)" value={{data.c}}/> {{data.n}}</label></li></ul></div></div></dd></dl>                   <br><br>      <div class="row pad-t-20" style="margin-left:0px"><p ng-show="selectedItemList.length > 0"><em><b>Selected Items:</b></em></p><span class="stateselected" data-ng-repeat="data in selectedItemList">{{data.n}} <span class="statecancel" data-ng-click="removeMultiSelRem(data)">X</span></span></div></div>',


        link: function(scope, element, attrs) {
            $(document).bind('click', function(e) {
                var $clicked = $(e.target);
                if (!$clicked.parents().hasClass("multiselect")) {
                    $(".multiselect dd ul").hide();
                    scope.showList = false;
                } else {
                    $(".multiselect dd ul").show();
                    //					scope.showList=true;
                }
            });
            scope.selectedItemList = [];
            if (shareData.sec != undefined) {
                scope.selectedItemList = shareData.sec;
            }
            scope.multiSelLocalFlag = false;
            scope.multiSelRemoteFlag = false;
            scope.singleRemoteSel = false;
            scope.singleLocalSel = false;
            scope.showList = false;
            //to toggle display of list in multi select
            scope.sliding = function() {
                scope.showList = !scope.showList;
            };
            // to show list when user is typing
            scope.typeSelectFilter = function() {
                scope.showList = true;
            };
            scope.sendData = function(object) {
                for (var i = 0; i < scope.selectedItemList.length; i++) {
                    if (scope.selectedItemList[i].c === object) {
                        scope.callback({
                            objectList: scope.selectedItemList[i]
                        });
                        break;
                    }
                }
            };
            // remove values when clicked on span and uncheck checkbox value in list 
            scope.removeMultiSelRem = function(object) {
                angular.forEach(scope.selectedItemList, function(item, key) {
                    if (item.c == object.c) {
                        $("#" + item.c).prop("checked", false);
                    }
                });
                var index = scope.selectedItemList.indexOf(object);
                scope.selectedItemList.splice(index, 1);
                scope.callback({
                    objectList: scope.selectedItemList
                });
            };

            shareData.resetAll = function() {
                scope.selectedItemList = [];
                scope.selectmodel = [];
                scope.callback({
                    objectList: scope.selectedItemList
                });
            };

            // store checked values function
            scope.multiSelectVals = function(object) {
                var index = scope.selectedItemList.indexOf(object);
                if (index !== -1) {
                    scope.selectedItemList.splice(index, 1);
                } else {
                    scope.selectedItemList.push(object);
                }
                scope.callback({
                    objectList: scope.selectedItemList
                });
            };


            if (attrs.dptype == "single") {
                if (attrs.optntype == "local") {
                    scope.selectedItemList = scope.options;
                    scope.singleLocalSel = true;
                } else if (attrs.optntype == "remote") {
                    ajax.get(attrs.optRemoteUrl).then(function(response) {
                        scope.selectedItemList = response.data;
                        scope.singleRemoteSel = true;
                    }, function(err) {
                        console.log(err);
                    });
                }
            } else if (attrs.dptype == "multiselect") {
                if (attrs.optntype == "local") {
                    scope.multiSelLocalFlag = true;
                } else if (attrs.optntype == "remote") {
                    ajax.get(attrs.optRemoteUrl).then(function(response) {
                        scope.optionsRemMulti = response.data;
                        scope.multiSelRemoteFlag = true;
                    }, function(err) {
                        console.log(err);
                    });
                }
            }
        }
    };

}]);
//CR-18078 Rectification directives
myApp.directive('customSelectTable', function() {
    return {
        restrict: "E",
        scope: {
            id: "@",
            selectmodel: "=",
            name: "@",
            placeholder: "@",
            options: "=",
            callback: "&",
        },
        template: '<div><dl class="multiselect"><dt><a class="statelisterr"><input data-ng-model="selectmodel" class="form-control pad-r-0 hida " type="text" data-ng-click="sliding()" data-ng-change="typeSelectFilter()" placeholder="Select"/><button type="button" id="caret" data-ng-click = "sliding()"> &#9660;</button><p class="multiSel"></p></a></dt><dd><div class="mutliSelect" id="multiSel" ng-show="showList"><div class="multiselect-content"><ul style="height: auto;min-height: 130px;"><li data-ng-repeat="data in options | filter:selectmodel " ><label class="reg bigchecklabel"><input type="checkbox" ng-checked="selectedItemList.indexOf(data) > -1" class="bigcheckbox" id="{{data.c}}" data-ng-click="multiSelectVals(data)" value={{data.c}}/> {{data.n}}</label></li></ul></div></div></dd></dl><br><br></div>',
        link: function(scope, element, attrs) {
            $(document).bind('click', function(e) {
                var $clicked = $(e.target);
                if (!$clicked.parents().hasClass("multiselect")) {
                    $(".multiselect dd ul").hide();
                    scope.showList = false;
                } else {
                    $(".multiselect dd ul").show();
                }
            });
            scope.selectedItemList = [];
            scope.showList = false;
            //to toggle display of list in multi select
            scope.sliding = function() {
                scope.showList = !scope.showList;
            };
            // to show list when user is typing
            scope.typeSelectFilter = function() {
                scope.showList = true;
            };
            // store checked values function
            scope.multiSelectVals = function(object) {
                var index = scope.selectedItemList.indexOf(object);
                if (index !== -1) {
                    scope.selectedItemList.splice(index, 1);
                } else {
                    scope.selectedItemList.push(object);
                }
                scope.callback({
                    objectList: scope.selectedItemList
                });
            };
        }
    };
});

myApp.directive('customSelectSearchable', [
    'ajax', '$document', '$rootScope', '$window', '$timeout',
    function(ajax, $document, $rootScope, $window, $timeout) {
        return {
            restrict: 'E',
            scope: {
                id: '@',
                name: '@',
                dptype: '@', // "single" | "multiselect"
                placeholder: '@', // placeholder for search input and empty trigger
                options: '=', // [{ id, value }]
                optntype: '@', // "local" | "remote"
                optRemoteUrl: '@', // URL for remote options (if optntype="remote")
                selectmodel: '=', // single: selected id; multi: array of ids
                callback: '&', // callback({ objectList: ... })
                label: '@', // optional label above the control
                listPlacement: '@' // 'top' | 'left' | 'right' | 'bottom'; default 'left'
            },

            template: '<div class="cs-wrapper" ng-class="{open: menuOpen}">' +
                '<label ng-if="label" class="cs-label">{{label}}</label>' +

                '<div class="cs-trigger" tabindex="0" ng-click="toggleMenu($event)" ng-keydown="onTriggerKeydown($event)">' +
                // SINGLE: show placeholder or truncated selected value (NO tooltip on trigger)
                '<span class="cs-trigger-text" ng-if="isSingle">' +
                '{{ getSingleDisplayText() }}' +
                '</span>' +

                // MULTI: chips in trigger (NO tooltip on chips)
                '<div class="cs-trigger-chips" ng-if="isMulti">' +
                '<span ng-if="selectedObjects.length === 0">{{ placeholder || "Select" }}</span>' +
                '<span class="cs-chip" ng-repeat="item in selectedObjects | limitTo:maxChips track by item.id">' +
                '<span class="cs-chip-text">{{ truncate(item.value) }}</span>' +
                '</span>' +
                '<span class="cs-chip cs-chip-more" ng-if="selectedObjects.length > maxChips">+{{selectedObjects.length - maxChips}} more</span>' +
                '</div>' +

                '<span class="cs-caret"><i class="fa fa-solid fa-chevron-down" style="font-size: 10px;"></i></span>' +
                '</div>' +

                // DROPDOWN
                '<div class="cs-menu" ng-if="menuOpen" ng-click="$event.stopPropagation()">' +
                '<ul class="cs-menu-list" role="listbox">' +

                // SEARCH
                '<li class="cs-menu-search">' +
                '<input type="text" class="form-control cs-search-input"' +
                ' ng-model="searchTerm"' +
                ' ng-model-options="{ debounce: 150 }"' +
                ' placeholder="{{ placeholder || \'Search\' }}"' +
                ' ng-keydown="onSearchKeydown($event)">' +
                '</li>' +

                // SINGLE SELECT ITEMS (Tooltip ONLY inside menu)
                '<li ng-if="isSingle"' +
                ' ng-repeat="item in (filtered = (dataSource | filter:{value:searchTerm})) track by item.id"' +
                ' ng-click="pickSingle(item)" class="cs-item" tabindex="0" role="option"' +
                ' ng-class="{selected: selectmodel === item.id}"' +
                ' ng-keydown="onSingleItemKeydown($event, item)">' +
                '<span class="cs-text"' +
                ' ng-attr-title="{{ hasLong(item.value) ? item.value : undefined }}"' +
                ' ng-attr-data-toggle="{{ hasLong(item.value) ? \'tooltip\' : undefined }}"' +
                ' ng-attr-data-placement="{{ listTooltipPlacement }}">' +
                '{{ truncate(item.value) }}' +
                '</span>' +
                '</li>' +
                '<li ng-if="isSingle && filtered.length === 0" class="cs-empty"><em>No items</em></li>' +

                // MULTI SELECT ITEMS (Tooltip ONLY inside menu)
                '<li ng-if="isMulti"' +
                ' ng-repeat="item in (dataSource | filter:{value:searchTerm}) track by item.id"' +
                ' class="cs-item cs-item-multi">' +
                '<label class="cs-checkwrap">' +
                '<input type="checkbox" ng-checked="isSelected(item)" ng-click="toggleMulti(item, $event)"> ' +
                '<span class="cs-text"' +
                ' ng-attr-title="{{ hasLong(item.value) ? item.value : undefined }}"' +
                ' ng-attr-data-toggle="{{ hasLong(item.value) ? \'tooltip\' : undefined }}"' +
                ' ng-attr-data-placement="{{ listTooltipPlacement }}">' +
                '{{ truncate(item.value) }}' +
                '</span>' +
                '</label>' +
                '</li>' +
                '<li ng-if="isMulti && (dataSource | filter:{value:searchTerm}).length === 0" class="cs-empty"><em>No items</em></li>' +

                '</ul>' +
                '</div>' +
                '</div>',

            link: function(scope, element, attrs) {
                scope.instanceId = attrs.id || ('cs-' + Math.floor(Math.random() * 1e9));
                var OPEN_EVENT = 'cs:open';

                // Close this menu if another instance opens
                var offOpen = $rootScope.$on(OPEN_EVENT, function(evt, openedId) {
                    if (openedId !== scope.instanceId && scope.menuOpen) {
                        scope.$applyAsync(function() {
                            scope.menuOpen = false;
                            destroyTooltips();
                        });
                    }
                });

                // ---- State ----
                scope.isSingle = (scope.dptype === 'single');
                scope.isMulti = (scope.dptype === 'multiselect');
                scope.menuOpen = false;
                scope.searchTerm = '';
                scope.dataSource = [];
                scope.selectedObjects = [];
                scope.maxChips = 5;

                // Tooltip placement (inside dropdown)
                scope.listTooltipPlacement = scope.listPlacement || 'left';
                scope.truncate = function(str) {
                    if (str === undefined || str === null) return '';
                    var s = String(str);
                    if (s.length > 100) return s.slice(0, 100) + '...';
                    return s;
                };
                // Tooltip predicate
                scope.hasLong = function(str) {
                    if (str === undefined || str === null) return false;
                    return String(str).length > 100;
                };

                // Bootstrap Tooltip helpers (items inside menu)
                function initTooltips() {
                    var $jq = $window.jQuery;
                    if (!$jq || !$jq.fn || !$jq.fn.tooltip) return;
                    // Only initialize tooltips within the dropdown menu
                    var $targets = $jq(element[0]).find('.cs-menu [data-toggle="tooltip"]');
                    if ($targets.length) {
                        try {
                            $targets.tooltip({
                                container: 'body',
                                boundary: 'viewport',
                                fallbackPlacements: ['top', 'left', 'right', 'bottom']
                            });
                        } catch (e) {
                            try {
                                $targets.tooltip();
                            } catch (_e) {}
                        }
                    }
                }

                function destroyTooltips() {
                    var $jq = $window.jQuery;
                    if (!$jq || !$jq.fn || !$jq.fn.tooltip) return;
                    var $targets = $jq(element[0]).find('.cs-menu [data-toggle="tooltip"]');
                    if ($targets.length) {
                        try {
                            $targets.tooltip('dispose');
                        } catch (e) {
                            try {
                                $targets.tooltip('destroy');
                            } catch (_e) {}
                        }
                    }
                }

                // ---- Load data ----
                function setSource(arr) {
                    scope.dataSource = Array.isArray(arr) ? arr : [];

                    if (scope.isSingle) ensureDefaultSingle();

                    if (scope.isMulti) {
                        if (!Array.isArray(scope.selectmodel)) scope.selectmodel = [];

                        // ID set
                        var idsAvailable = {};
                        for (var i = 0; i < scope.dataSource.length; i++) {
                            idsAvailable[scope.dataSource[i].id] = true;
                        }
                        // Filter selected ids
                        var filteredIds = [];
                        for (var j = 0; j < scope.selectmodel.length; j++) {
                            if (idsAvailable[scope.selectmodel[j]]) filteredIds.push(scope.selectmodel[j]);
                        }
                        scope.selectmodel = filteredIds;

                        // Build selected objects
                        scope.selectedObjects = [];
                        for (var k = 0; k < scope.dataSource.length; k++) {
                            var o = scope.dataSource[k];
                            if (scope.selectmodel.indexOf(o.id) !== -1) scope.selectedObjects.push(o);
                        }
                    }

                    // Tooltips re-init after data changes (only when menu is open)
                    if (scope.menuOpen) $timeout(initTooltips, 0);
                }

                // Initialize data source
                if (scope.optntype === 'remote') {
                    ajax.get(scope.optRemoteUrl).then(function(res) {
                        setSource(res && Array.isArray(res.data) ? res.data : []);
                    }, function() {
                        setSource([]);
                    });
                } else {
                    setSource(scope.options);
                }

                // Watch for async updates from the controller
                var unwatchOptions = scope.$watchCollection('options', function(newArr) {
                    setSource(newArr);
                });

                // ---- Single helpers ----
                function ensureDefaultSingle() {
                    var exists = false;
                    for (var i = 0; i < scope.dataSource.length; i++) {
                        if (scope.dataSource[i].id === scope.selectmodel) {
                            exists = true;
                            break;
                        }
                    }
                    if (!exists) scope.selectmodel = '';
                }

                function findById(id) {
                    for (var i = 0; i < scope.dataSource.length; i++) {
                        if (scope.dataSource[i].id === id) return scope.dataSource[i];
                    }
                    return null;
                }

                // Single text helpers (NO tooltip on trigger)
                scope.getSingleDisplayText = function() {
                    var obj = findById(scope.selectmodel);
                    if (obj && obj.value) return scope.truncate(obj.value);
                    return scope.placeholder || 'Select';
                };

                // Multi helper
                scope.isSelected = function(item) {
                    for (var i = 0; i < scope.selectedObjects.length; i++) {
                        if (scope.selectedObjects[i].id === item.id) return true;
                    }
                    return false;
                };

                // ---- Trigger behavior
                scope.toggleMenu = function($event) {
                    $event.stopPropagation();
                    scope.menuOpen = !scope.menuOpen;

                    if (scope.menuOpen) {
                        // Broadcast open to close other instances
                        $rootScope.$broadcast(OPEN_EVENT, scope.instanceId);

                        // focus search and init menu tooltips
                        $timeout(function() {
                            var input = element[0].querySelector('.cs-search-input');
                            if (input) input.focus();
                            initTooltips(); // initialize tooltips
                        }, 0);
                    } else {
                        destroyTooltips();
                    }
                };

                // Outside click: close THIS instance
                var outside = function() {
                    scope.$apply(function() {
                        scope.menuOpen = false;
                        destroyTooltips();
                    });
                };
                $document.on('click', outside);

                element.on('$destroy', function() {
                    destroyTooltips();
                    $document.off('click', outside);
                    if (typeof unwatchOptions === 'function') unwatchOptions();
                    if (typeof offOpen === 'function') offOpen();
                });

                // Keyboard on trigger: open/close
                scope.onTriggerKeydown = function(e) {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        scope.menuOpen = true;
                        $rootScope.$broadcast(OPEN_EVENT, scope.instanceId);
                        $timeout(function() {
                            var input = element[0].querySelector('.cs-search-input');
                            if (input) input.focus();
                            initTooltips();
                        }, 0);
                    } else if (e.key === 'Escape') {
                        scope.menuOpen = false;
                        destroyTooltips();
                    }
                };

                // Keyboard in search (Esc closes)
                scope.onSearchKeydown = function(e) {
                    if (e.key === 'Escape') {
                        scope.menuOpen = false;
                        destroyTooltips();
                    }
                };

                // Re-init tooltips after filtering text changes (list re-renders)
                scope.$watch('searchTerm', function() {
                    if (scope.menuOpen) $timeout(initTooltips, 0);
                });

                // ---- Single: pick item (CLOSE menu; tooltips removed)
                scope.pickSingle = function(item) {
                    // if (scope.selectmodel === item.id) {
                    //   // deselect and close
                    //   scope.selectmodel = '';
                    //   scope.callback({ objectList: null });
                    //   scope.menuOpen = false;
                    //   destroyTooltips();
                    // } else {
                    // select and close
                    scope.selectmodel = item.id;
                    scope.callback({
                        objectList: item
                    }); // { id, value }
                    scope.menuOpen = false;
                    destroyTooltips();
                    // }

                    // Optional: blur trigger to remove lingering focus ring
                    $timeout(function() {
                        var trigger = element[0].querySelector('.cs-trigger');
                        if (trigger) trigger.blur();
                    }, 0);
                };

                // Keyboard support: Enter/Space on single item selects and closes the menu
                scope.onSingleItemKeydown = function(e, item) {
                    if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        scope.pickSingle(item); // will close menu & destroy tooltips
                    } else if (e.key === 'Escape') {
                        scope.menuOpen = false;
                        destroyTooltips();
                    }
                };

                // ---- Multi: toggle item (keep menu open; tooltips remain only inside menu)
                scope.toggleMulti = function(item, $event) {
                    $event.stopPropagation();

                    var idx = -1;
                    for (var i = 0; i < scope.selectedObjects.length; i++) {
                        if (scope.selectedObjects[i].id === item.id) {
                            idx = i;
                            break;
                        }
                    }
                    if (idx !== -1) {
                        scope.selectedObjects.splice(idx, 1);
                    } else {
                        scope.selectedObjects.push(item);
                    }

                    if (!Array.isArray(scope.selectmodel)) scope.selectmodel = [];
                    scope.selectmodel = scope.selectedObjects.map(function(o) {
                        return o.id;
                    });

                    scope.callback({
                        objectList: scope.selectedObjects.slice()
                    });

                    // Chips update, but tooltips are only in menu, so just re-init menu tooltips
                    if (scope.menuOpen) $timeout(initTooltips, 0);
                };
            }
        };
    }
]);

myApp.directive('customSelectArn', ['ajax', '$http', '$compile', 'shareData', function(ajax, $http, $compile, shareData) {

    return {
        restrict: "E",
        scope: {
            id: "@",
            selectmodel: "=",
            name: "@",
            dptype: "@",
            placeholder: "@",
            options: "=",
            optntype: "@",
            optRemoteUrl: "@",
            callback: "&",
        },
        template: '<select data-ng-model="selectmodel" class="form-control" id={{id}} name={{name}} data-ng-options="data for data in selectedItemList" data-ng-change="sendData(this.selectmodel)" data-ng-if="singleLocalSel" ><option style="display:none" value="">Select</option></select>' +

            '<select data-ng-model="selectmodel" class="form-control" id={{id}} name={{name}} data-ng-options="data for data in selectedItemList" data-ng-change="sendData(this.selectmodel)" data-ng-if="singleRemoteSel">data-ng-show="singleLocalSel" ><option style="display:none" value="">Select</option></select>' +

            '<div data-ng-if="multiSelLocalFlag"><dl class="multiselect"><dt><a href="#" class="statelisterr"><input data-ng-model="selectmodel" class="form-control pad-r-0 hida " type="text" data-ng-click="sliding()" data-ng-change="typeSelectFilter()" placeholder="Select"/><button type="button" id="caret" data-ng-click = "sliding()"> &#9660;</button><p class="multiSel"></p></a></dt><dd><div class="mutliSelect" id="multiSel" ng-show="showList"><div class="multiselect-content"><ul><li data-ng-repeat="data in options" ><label class="reg bigchecklabel"><input type="checkbox" ng-checked="selectedItemList.indexOf(data) > -1" class="bigcheckbox" id="{{data}}" data-ng-click="multiSelectVals(data)" ng-disabled ="data.f" value={{data}}/> {{data}}</label></li></ul></div></div></dd></dl> <br><br>' +

            '<div data-ng-if="multiSelRemoteFlag"><dl class="multiselect"><dt><a href="#" class="statelisterr"><input data-ng-model="selectmodel" class="form-control pad-r-0 hida " type="text" data-ng-click="sliding()" placeholder="Select" data-ng-change="typeSelectFilter()" /><button type="button" id="caret" data-ng-click = "sliding()"> &#9660;</button><p class="multiSel"></p></a></dt><dd><div class="mutliSelect" id="multiSel" ng-show="showList"><div class="multiselect-content"><ul><li id="selListDir" data-ng-repeat="data in optionsRemMulti | filter:selectmodel" ><label class="reg bigchecklabel"><input type="checkbox" ng-checked="selectedItemList.indexOf(data) > -1"  class="bigcheckbox" id="{{data.c}}" data-ng-click="multiSelectVals(data)" value={{data.c}}/> {{data.n}}</label></li></ul></div></div></dd></dl> <br><br>',


        link: function(scope, element, attrs) {
            $(document).bind('click', function(e) {
                var $clicked = $(e.target);
                if (!$clicked.parents().hasClass("multiselect")) {
                    $(".multiselect dd ul").hide();
                    scope.showList = false;
                } else {
                    $(".multiselect dd ul").show();
                    //					scope.showList=true;
                }
            });
            scope.selectedItemList = [];
            if (shareData.sec != undefined) {
                scope.selectedItemList = shareData.drcArn;
            }
            scope.multiSelLocalFlag = false;
            scope.multiSelRemoteFlag = false;
            scope.singleRemoteSel = false;
            scope.singleLocalSel = false;
            scope.showList = false;
            //to toggle display of list in multi select
            scope.sliding = function() {
                scope.showList = !scope.showList;
            };
            // to show list when user is typing
            scope.typeSelectFilter = function() {
                scope.showList = true;
            };
            scope.sendData = function(object) {
                for (var i = 0; i < scope.selectedItemList.length; i++) {
                    if (scope.selectedItemList[i].c === object) {
                        scope.callback({
                            objectList: scope.selectedItemList[i]
                        });
                        break;
                    }
                }
            };
            // remove values when clicked on span and uncheck checkbox value in list 
            scope.removeMultiSelRem = function(object) {
                angular.forEach(scope.selectedItemList, function(item, key) {
                    if (item.c == object.c) {
                        $("#" + item.c).prop("checked", false);
                    }
                });
                var index = scope.selectedItemList.indexOf(object);
                scope.selectedItemList.splice(index, 1);
                scope.callback({
                    objectList: scope.selectedItemList
                });
            };

            shareData.resetAll = function() {
                scope.selectedItemList = [];
                scope.selectmodel = [];
                scope.callback({
                    objectList: scope.selectedItemList
                });
            };

            // store checked values function
            scope.multiSelectVals = function(object) {
                var index = scope.selectedItemList.indexOf(object);
                if (index !== -1) {
                    scope.selectedItemList.splice(index, 1);
                } else {
                    scope.selectedItemList.push(object);
                }
                scope.callback({
                    objectList: scope.selectedItemList
                });
            };


            if (attrs.dptype == "single") {
                if (attrs.optntype == "local") {
                    scope.selectedItemList = scope.options;
                    scope.singleLocalSel = true;
                } else if (attrs.optntype == "remote") {
                    ajax.get(attrs.optRemoteUrl).then(function(response) {
                        scope.selectedItemList = response.data;
                        scope.singleRemoteSel = true;
                    }, function(err) {
                        console.log(err);
                    });
                }
            } else if (attrs.dptype == "multiselect") {
                if (attrs.optntype == "local") {
                    scope.multiSelLocalFlag = true;
                } else if (attrs.optntype == "remote") {
                    ajax.get(attrs.optRemoteUrl).then(function(response) {
                        scope.optionsRemMulti = response.data;
                        scope.multiSelRemoteFlag = true;
                    }, function(err) {
                        console.log(err);
                    });
                }
            }
        }
    };

}]);

myApp.directive('fileModel', ['$q', 'ajax', '$parse', '$http', '$compile', 'utilFunctions', '$timeout', 'cache', '$location', function($q, ajax, $parse, $http, $compile, utilFunctions, $timeout, cache, $location) {
    function getDocSize() {
        var deferred = $q.defer();
        if (cache.get('docsize').length > 0) {
            deferred.resolve(cache.get('docsize'));
        } else {
            ajax.get("/master/docsize").then(function(resp) {
                cache.set('docsize', resp.data);
                deferred.resolve(resp.data);
            }, function(err) {
                deferred.reject({
                    "error": "Unable to read File Max Size."
                });
            });
        }


        return deferred.promise;
    }

    function link(scope, element, attrs) {
        if (scope.mandatory) {
            scope.required = "required";
        } else {
            scope.required = "";
        }
        //scope.progressbar = "0%";
        // scope.uploading = false;
        scope.abortUpload = function() {
            if (scope.currentConnection) {
                scope.currentConnection.abort();
            }
        };
        /* parked for later implmmmmmm
        element.on('dragover', function (e) {
        	e.preventDefault();
        	e.stopPropagation();
        });
        element.on('dragenter', function (e) {
        	e.preventDefault();
        	e.stopPropagation();
        });
        element.on('drop', function (e) {
        	e.preventDefault();
        	e.stopPropagation();
        	if(e.originalEvent.dataTransfer.files.length > 0) {
        		console.log(e.originalEvent.dataTransfer.files)
        	}
        	return false;
        });*/
        scope.getAllowedSize = function() {
            var allow_size = 1000;
            $.map(scope.maxSizeArray, function(upitem) {
                if (upitem.c === scope.docType) {
                    allow_size = parseInt(upitem.n, 10) / 1024;
                }
            });
            return allow_size;
        };
        scope.setError = function(errMsg) {
            $timeout(function() {
                scope.$apply(function() {
                    scope.errVar = errMsg;
                });
            }, 10);
        };
        scope.validateFile = function() {
            scope.setError("");
            var file = element.find("input")[0]['files'][0],
                fileReader = new FileReader(),
                header = "",
                i, type, arr;
            if (file.name && file.name.length > 75) {
                scope.setError("Invalid filename, filename can not exceed 75 characters");
                return false;
            }

            scope.allow_size = scope.getAllowedSize();
            if ((file.size) / 1024 <= scope.allow_size) {
                fileReader.readAsArrayBuffer(file);
                fileReader.onloadend = function(e) {
                    arr = (new Uint8Array(e.target.result)).subarray(0, 4);
                    for (i = 0; i < arr.length; i = i + 1) {
                        header += arr[i].toString(16);
                    }
                    switch (header) {
                        case "89504e47":
                            type = "image/png";
                            break;
                        case "ffd8ffe0":
                        case "ffd8ffe1":
                        case "ffd8ffe2":
                            type = "image/jpeg";
                            break;
                        case "25504446":
                            type = "application/pdf";
                            break;
                    }
                    var formdata = new FormData();
                    formdata.append("upfile", file);
                    formdata.append("ty", scope.docType);
                    formdata.append("applnid", scope.applnId);
                    if (scope.stCode) {
                        formdata.append("stcd", scope.stCode.c);
                    }
                    if (scope.docType === "PHOT") {
                        if (file.type === "image/jpeg" && type !== "image/jpeg") {
                            $(element).find("input").val('');
                            scope.setError("JPEG file uploaded is corrupted");
                        } else if (file.type !== "image/jpeg") {
                            $(element).find("input").val('');
                            scope.setError("Only JPEG file format is allowed");
                        } else {
                            scope.setError("");
                            scope.upload(formdata, file.size);
                        }
                    } else {
                        if (type !== "image/jpeg" && type !== "application/pdf") {
                            $(element).find("input").val('');
                            if (file.type === "application/pdf" && type !== "application/pdf") {
                                scope.setError("PDF file uploaded is corrupted");
                            } else if (file.type === "image/jpeg" && type !== "image/jpeg") {
                                scope.setError("JPEG file uploaded is corrupted");
                            } else {
                                scope.setError("Only PDF or JPEG file format is allowed");
                            }
                        } else {
                            scope.setError("");
                            scope.upload(formdata, file.size);
                        }
                    }
                };

            } else {
                $(element).find("input").val('');
                if (scope.allow_size >= 1000) {
                    scope.setError("Maximum file size for upload is " + (scope.allow_size / 1000) + "MB");
                } else {
                    scope.setError("Max file upload size is " + scope.allow_size + " KB");
                }
            }
        };
        scope.upload = function(formdata, sz) {
            //added headers for metrics -- any queries pls ask Harsha
            var url;
            if (scope.applnId === "GRVNC") {

                if ($location.path().indexOf("auth") !== -1) {

                    url = "/document/post/upload/grievance";
                } else {

                    if (!scope.stCode) {
                        $(element).find("input").val('');
                        scope.setError("Please enter State first");
                        return;
                    }

                    url = "/document/pre/upload/grievance";
                }
            } else {
                if (scope.docType === 'RETC') {
                    url = "/document/returns_document";
                } else {
                    url = "/document";
                }

            }
            scope.currentConnection = $.ajax({
                type: "POST",
                url: url,
                enctype: 'multipart/form-data',
                data: formdata,
                headers: {
                    "sz": sz
                },
                cache: false,
                contentType: false,
                processData: false,
                beforeSend: function(request) {
                    //scope.$apply(function () {
                    scope.uploading = true;
                    //});
                    $(element).find("input").attr('disabled', true);
                },
                complete: function() {
                    $(element).find("input").attr('disabled', false);
                },
                success: function(data) {
                    if (!attrs.maxFiles || parseInt(attrs.maxFiles, 10) === 1) {
                        scope.ngModel = [];
                    } else {
                        if (!scope.ngModel) {
                            scope.ngModel = [];
                        }
                    }
                    scope.ngModel.push(data);
                    $(element).find("input").val('');
                    scope.setError("");
                    $timeout(function() {
                        scope.$apply(function() {
                            scope.uploadSuccess = true;
                            scope.uploading = false;
                            $(element).find("input").attr('disabled', false);
                        });
                    }, 100);
                },
                error: function(xhr) {
                    if (xhr.status === 403) {
                        $().resetDigest();
                        location.href = "error/accessdenied";
                    }
                    $(element).find("input").val('');
                    scope.setError("Errors encountered while uploading the file");
                    $timeout(function() {
                        scope.$apply(function() {
                            scope.uploading = false;
                            scope.uploadSuccess = false;
                            scope.progress_bar = "0%";
                        });
                    }, 100);
                },
                xhr: function() {
                    var xhr = $.ajaxSettings.xhr(),
                        upperc;
                    xhr.upload.onprogress = function(evt) {
                        $timeout(function() {
                            scope.$apply(function() {
                                upperc = Math.ceil(evt.loaded / evt.total * 100);
                                scope.progress_bar = ((upperc === 100) ? 99 : upperc) + "%";
                            });
                        }, 100);
                    };
                    xhr.upload.onload = function() {
                        //console.log('DONE!') 
                    };
                    return xhr;
                }
            });
        };
        element.bind('change', function() {
            if (scope.docType === "" || !scope.docType) {
                scope.setError("Please select the type of document");
                $(element).find("input").val('');
                return;
            }
            getDocSize().then(function(data) {
                scope.maxSizeArray = data;
            }, function(err) {
                scope.maxSizeArray = [];

            })['finally'](function() {
                scope.validateFile();
            });

            if ($("video").length > 0) {
                $("video").fadeOut("slow");
            }
            if ($("canvas").length > 0) {
                $("canvas").fadeOut("slow");
            }
        });
    }
    return {
        restrict: 'E',
        scope: {
            ngModel: '=',
            docType: '=',
            id: '@',
            name: '@',
            maxFiles: '@',
            mandatory: '@',
            applnId: "=",
            stCode: "="
        },
        template: function(attrs) {
            var output = "<input id='{{id}}' name='{{name}}' type='file' '{{required}}'";
            output += "/><p class='err' data-ng-bind='errVar'></p><div class='progress' data-ng-show='uploading'>" +
                "<div class='progress-bar' ng-class='{\"progress-bar-danger\" : uploadFailed, \"progress-bar-success\" : uploadSuccess}' role='progressbar' style='width:{{progress_bar}}'>{{progress_bar}}</div></div>" +
                "<button type='button' ng-if='uploading' class='btn btn-sm btn-danger' ng-click='abortUpload()'>Cancel Upload</button>";
            return output;
        },
        compile: function(ele) {
            return link;
        }
    };
}]);
myApp.directive("isAuth", function() {
    return {
        restrict: 'A',
        link: function(scope, element) {
            element.bind('click', function() {
                if (!$().getCookie("localAuthToken") && $().getCookie("localAuthToken") === "") {
                    $().keepalive();
                }
            });
        }
    };
});
myApp.directive("confClick", ["utilFunctions", "$compile", function(utilFunctions, $compile) {
    return {
        priority: -1,
        restrict: 'A',
        scope: {
            confirmFunction: "&confClick"
        },
        link: function(scope, element, attrs) {
            element.bind('click', function(e) {
                var msg = attrs.msg,
                    conf;
                if (!msg || msg === "") {
                    msg = "Are you sure, you want to continue?";
                }
                conf = utilFunctions.createDialogue({
                    "type": "Warning",
                    "title": "Warning",
                    "message": msg,
                    "callback": "confirmFunction()",
                    "ok_btn_title": "Proceed",
                    "cancel_btn_title": "Cancel"
                });

                $('body').append($compile(conf)(scope));
                $("#confirmDlg").modal('show');
                //if(confirm(msg))
                //scope.confirmFunction();
            });
        }
    };
}]);
myApp.service('cameraAPI', ['$q', function($q) {

    this.video_cap = {
        "video": true
    };
    this.checkWebCam = function() {

        if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
            // Firefox 38+ seems having support of enumerateDevicesx
            navigator.enumerateDevices = function(callback) {
                navigator.mediaDevices.enumerateDevices().then(callback);
            };
        }
        var canEnumerate = false,
            deferred = $q.defer(),
            con = {
                camera: false
            },
            x, i, device;
        if (typeof MediaStreamTrack !== 'undefined' && 'getSources' in MediaStreamTrack) {
            canEnumerate = true;
        } else if (navigator.mediaDevices && !!navigator.mediaDevices.enumerateDevices) {
            canEnumerate = true;
        }
        if (!navigator.enumerateDevices && window.MediaStreamTrack && window.MediaStreamTrack.getSources) {
            navigator.enumerateDevices = window.MediaStreamTrack.getSources.bind(window.MediaStreamTrack);
        }

        if (!navigator.enumerateDevices && navigator.enumerateDevices) {
            navigator.enumerateDevices = navigator.enumerateDevices.bind(navigator);
        }
        if (navigator.enumerateDevices) {
            x = navigator.enumerateDevices(function(devices) {
                for (i = 0; i < devices.length; i = i + 1) {
                    device = devices[i];
                    if (device.kind === 'video' || device.kind === 'videoinput') {
                        con = {
                            camera: true
                        };
                    }
                }
                deferred.resolve(con);
            });
            return deferred.promise;
        }
    };

    this.openCamera = function(videoEle, canvas) {
        var videoObj = document.getElementById(videoEle),
            deferred = $q.defer();

        /*$("#" + canvas).fadeOut("slow", function () {
            $("#" + videoEle).fadeIn();
        });*/
        try {
            if (navigator.webkitGetUserMedia) {
                navigator.webkitGetUserMedia(this.video_cap, function(stream) {
                    videoObj.src = window.URL.createObjectURL(stream);
                    var playPromise = videoObj.play();
                    //console.log(playPromise)
                    if (playPromise !== undefined) {
                        playPromise.then(function() {
                            deferred.resolve(stream.getTracks()[0]);
                        }, function(error) {
                            deferred.reject({
                                "error": "Unable to get media from device camera."
                            });
                        });
                    }
                }, function(error) {
                    //console.log("error code"+ error.code);
                    deferred.reject({
                        "error": "Unable to get media from device camera."
                    });
                });
            } else if (navigator.mediaDevices.getUserMedia) {
                navigator.mediaDevices.getUserMedia({
                    video: true
                }).then(function(stream) {
                    videoObj.src = window.URL.createObjectURL(stream);
                    //console.log(stream)
                    var playPromise = videoObj.play();
                    if (playPromise !== undefined) {
                        playPromise.then(function() {
                            deferred.resolve(stream.getTracks()[0]);
                        }, function() {
                            deferred.reject({
                                "error": "Unable to get media from device camera."
                            });
                        });
                    }
                }, function(error) {
                    //console.log("error"+ error.code);
                    deferred.reject({
                        "error": "Unable to get media from device camera."
                    });
                });
            } else if (navigator.getUserMedia) {
                //standard
                navigator.getUserMedia(this.video_cap, function(stream) {
                    videoObj.src = stream;
                    var playPromise = videoObj.play();
                    if (playPromise !== undefined) {
                        playPromise.then(function() {
                            deferred.resolve(stream.getTracks()[0]);
                        }, function(error) {
                            deferred.reject({
                                "error": "Unable to get media from device camera."
                            });
                        });
                    }
                }, function(error) {
                    //console.log("error code"+ error.code)
                    deferred.reject({
                        "error": "Unable to get media from device camera."
                    });
                });
            }
        } catch (e) {
            deferred.reject({
                "error": "Unable to get media from device camera."
            });
        }


        return deferred.promise;
    };
    this.closeCamera = function(stream) {
        stream.stop();
    };
    this.uploadPhoto = function(docType) {
        //console.log("Upload" + docType);
    };
}]);
myApp.directive("radioChbx", [
    function() {
        return {
            restrict: 'A',
            scope: {
                ngModel: "="
            },
            link: function(scope, element, attrs) {
                if (scope.ngModel === undefined && $(element).prop("type") !== "radio") {
                    scope.ngModel = "N";
                }
                element.bind('click', function(e) {
                    scope.$apply(function() {
                        if ($(element).prop("type") === "radio") {
                            scope.ngModel = $(element).prop("value");
                        } else {
                            scope.ngModel = ($(element).prop("checked")) ? "Y" : "N";
                        }
                    });
                });
            }
        };
    }
]);
myApp.directive('link', function() {
    return {
        restrict: 'A',
        link: function(scope, elem, attrs) {
            $(elem).find('a:not([href="#"])').attr("target", "_self");
        }
    };
});
myApp.directive('accessibleForm', function() {
    return {
        restrict: 'A',
        scope: {
            "accessibleForm": "&"
        },
        link: function(scope, elem, attrs) {
            attrs.$set('autocomplete', "off");
            attrs.$set('novalidate', "");
            var $el = $(elem),
                submitBtn = $el.find('button[type="submit"]');
            submitBtn.on('dblclick', function() {
                return false;
            });
            elem.on('submit', function(e) {
                /*var firstInvalid = elem[0].querySelector('.ng-invalid') || elem[0].querySelector('.ng-invalid:not(.ng-invalid-parse)');
                if (firstInvalid) {
                    firstInvalid.focus();
                } else {
					
				}*/
                var notEng, invalid_elements;
                $(elem).find("input[type=text], textarea").each(function() {
                    if ($(this).val().trim() != "" && (!/^[A-Za-z0-9@#$%&*()-_ =+:;'"/\<>₹%\n\r!,.~?]+$/.test($(this).val().trim()))) {
                        if (scope.$parent[attrs['name']][$(this).attr("name")]) {
                            scope.$parent[attrs['name']][$(this).attr("name")].$setValidity("text", false);
                            invalid_elements = $(elem).find('.ng-invalid');
                            if (invalid_elements.length > 0) {
                                invalid_elements[0].focus();
                            }

                        }
                        notEng = true;
                    } else {
                        if (scope.$parent[attrs['name']][$(this).attr("name")]) {
                            scope.$parent[attrs['name']][$(this).attr("name")].$setValidity("text", true);
                        }
                    }
                });
                if (!notEng) {
                    scope.accessibleForm();
                } else {
                    scope.$apply();
                }
            });
        }
    };
});
myApp.directive('autocompleteDropdown', ['$q', '$parse', '$http', '$sce', '$timeout', '$templateCache', '$interpolate', '$window', 'shareData', '$location',
    function($q, $parse, $http, $sce, $timeout, $templateCache, $interpolate, $window, shareData, $location) {
        var KEY_DW = 40,
            KEY_RT = 39,
            KEY_UP = 38,
            KEY_LF = 37,
            KEY_ES = 27,
            KEY_EN = 13,
            MIN_LENGTH = 3,
            BLUR_TIMEOUT = 200,
            TEMPLATE_URL = '/pages/registration/autocompleteGoodsServices.html';
        //ng-blur="hideResults($event)"
        $templateCache.put(TEMPLATE_URL,
            '<div class="autocomplete-holder" data-ng-mouseup="mouseup($event)" data-ng-mousedown="mousedown($event)">' +
            '  <input id="{{id}}_value" name="{{inputName}}" data-ng-model="searchStr" type="text" placeholder="{{placeholder}}"' +
            'data-ng-blur="hideResults($event)"  data-ng-focus="focusHandler()" maxlength="{{maxlength}}" class="form-control" autocapitalize="off" autocorrect="off" autocomplete="off" data-ng-change="inputChangeHandler(searchStr)" data-ng-readonly="disableAfterSelect && selectedResult" data-ng-class="{\'hasclear\':disableAfterSelect}"/><span data-ng-if="disableAfterSelect && searchStr.length > 0 && selectedResult" data-ng-click="resetField()" class="clearer fa fa-close"></span>' +
            '  <div id="{{id}}_dropdown" class="autocomplete-dropdown" ng-show="showDropdown" ng-class="{\'dpdwn\' : !showViewAll && results.length>5 }">' +
            '    <div class="autocomplete-searching" ng-show="searching" ng-bind="textSearching"></div>' +
            '    <div class="autocomplete-searching" ng-show="!searching && (!results || results.length == 0)" ng-bind="textNoResults"></div>' +
            '    <div class="autocomplete-row" ng-repeat="result in results | limitTo: showViewAll ? 5 : results.length" ng-click="selectResult(result)" ' +
            ' ng-mouseenter="hoverRow($index)" ng-class="{\'autocomplete-selected-row\': $index == currentIndex}">' +
            '      <div class="autocomplete-title" ng-if="matchClass && dropdownSearch != \'true\' "  ng-bind-html="result.title"></div>' +
            '      <div class="autocomplete-title" ng-if="!matchClass && dropdownSearch != \'true\' ">{{ result.title }}</div>' +
            '      <div ng-if="matchClass && result.description && result.description != \'\'" class="autocomplete-desc" ng-bind-html="result.description"></div>' +
            '      <div ng-if="!matchClass && result.description && result.description != \'\'" class="autocomplete-desc">{{result.description}}</div>' +
            '    </div>' +
            '<div class="autocomplete-dropdown-all" ng-show="showDropdown && results.length>5 && showViewAll"><p ng-click="viewAll()"> View All</p></div>' +
            '  </div>' +
            '</div>');

        function link(scope, elem, attrs, ctrl) {
            var inputField = elem.find('input'),
                minlength = MIN_LENGTH,
                searchTimer = null,
                hideTimer, httpCanceller = null,
                dd = elem[0].querySelector('.autocomplete-dropdown'),
                isScrollOn = false,
                mousedownOn = null,
                displaySearching, displayNoResults, $popup;
            scope.currentIndex = null;
            scope.searching = false;
            scope.selectedResult = false;
            if (scope.showViewAll === "true" || scope.showViewAll === true) {
                scope.showViewAll = true;
            } else {
                scope.showViewAll = false;
            }

            function clickoutHandlerForDropdown(event) {
                mousedownOn = null;
                scope.hideResults(event);
                document.body.removeEventListener('click', clickoutHandlerForDropdown);
            }

            // for IE8 quirkiness about event.which
            function ie8EventNormalizer(event) {
                return event.which || event.keyCode;
            }

            function extractValue(obj, key) {
                var keys, result, i;
                if (key) {
                    keys = key.split('.');
                    result = obj;
                    for (i = 0; i < keys.length; i = i + 1) {
                        result = result[keys[i]];
                    }
                } else {
                    result = obj;
                }
                return result;
            }

            function extractTitle(data) {
                return scope.titleField.split(',').map(function(field) {
                    return extractValue(data, field);
                }).join(' ');
            }

            function findMatchString(target, str) {
                var result, matches, re;
                re = new RegExp(str.replace(/[.*+?\^${}()|\[\]\\]/g, '\\$&'), 'i');
                if (!target) {
                    return;
                }
                if (!target.match || !target.replace) {
                    target = target.toString();
                }
                matches = target.match(re);
                if (matches) {
                    result = target.replace(re, '<span class="' + scope.matchClass + '">' + matches[0] + '</span>');
                } else {
                    result = target;
                }
                return $sce.trustAsHtml(result);
            }

            function initResults() {
                scope.showDropdown = displaySearching;
                scope.currentIndex = -1;
                scope.results = [];
            }

            function clearResults() {
                scope.showDropdown = false;
                scope.results = [];
                if (dd) {
                    dd.scrollTop = 0;
                }
            }

            function processResults(responseData, str) {
                var i, description, text, formattedText, formattedDesc;
                if (responseData && responseData.length > 0) {
                    scope.results = [];
                    for (i = 0; i < responseData.length; i = i + 1) {
                        //CR#9636 Changes
                        if (scope.compSelector && scope.compSelector.length > 0) {
                            if (scope.compSelector.indexOf(responseData[i].c) > -1)
                                continue;
                        }
                        if (scope.titleField && scope.titleField !== '') {
                            text = formattedText = extractTitle(responseData[i]);
                        }
                        description = '';
                        if (scope.descriptionField) {
                            description = formattedDesc = extractValue(responseData[i], scope.descriptionField);
                        }
                        if (scope.matchClass) {
                            formattedText = findMatchString(text, str);
                            formattedDesc = findMatchString(description, str);
                        }
                        scope.results[scope.results.length] = {
                            title: formattedText,
                            description: formattedDesc,
                            originalObject: responseData[i]
                        };
                    }
                } else {
                    scope.results = [];
                }
                if (scope.results.length === 0 && !displayNoResults) {
                    scope.showDropdown = false;
                } else {
                    scope.showDropdown = true;
                }
            }

            function cancelHttpRequest() {
                if (httpCanceller) {
                    httpCanceller.resolve();
                }
            }

            function getLocalResults(str) {
                //console.log("local results")
                var i, match, s, value, matches, searchFields = [];
                searchFields.push(scope.titleField);
                searchFields.push(scope.descriptionField);
                matches = [];
                for (i = 0; i < scope.localData.length; i = i + 1) {
                    match = false;
                    for (s = 0; s < searchFields.length; s = s + 1) {
                        value = extractValue(scope.localData[i], searchFields[s]) || '';
                        match = match || (value.toString().toLowerCase().indexOf(str.toString().toLowerCase()) >= 0);
                    }

                    if (match) {
                        matches[matches.length] = scope.localData[i];
                    }
                }
                return matches;
            }

            function getRemoteResults(str) {
                if (str === "" || str === undefined) {
                    scope.searching = false;
                    return;
                }
                var params = {
                        params: {
                            "q": str
                        }
                    },
                    url = scope.remoteUrl;
                var apiURL = url + str;
                if (scope.firstParam && scope.secondParam) {
                    apiURL = url + '?' + 'inputText=' + str + '&' + scope.firstParam + '&' + scope.secondParam;
                }
                cancelHttpRequest();
                httpCanceller = $q.defer();
                params.timeout = httpCanceller.promise;
                $http.get(apiURL)
                    .success(function(responseData) {
                        scope.searching = false;
                        processResults(extractValue(responseData, "data"), str);
                    }).error(function(err) {
                        scope.searching = false;
                        //console.log("Error");
                    });
            }

            function searchTimerComplete(str) {
                if ((!str || str.length < minlength) && scope.dropdownSearch !== 'true') {
                    return;
                }
                if (scope.localData) {
                    setTimeout(function() {
                        scope.$apply(function() {
                            var matches = getLocalResults(str);
                            scope.searching = false;
                            processResults(matches, str);
                        });
                    });
                } else {
                    getRemoteResults(str);
                }
            }
            scope.focusHandler = function() {
                if (!scope.showDropdown && scope.dropdownSearch === 'true') {
                    initResults();
                    scope.searchStr = "";
                    scope.searching = true;
                    searchTimerComplete(scope.searchStr);
                }
            };

            function keyupHandler(event) {
                var which = ie8EventNormalizer(event);
                if (which === KEY_LF || which === KEY_RT) {
                    return;
                }
                if (which === KEY_UP || which === KEY_EN) {
                    event.preventDefault();
                } else if (which === KEY_DW) {
                    event.preventDefault();
                    if (!scope.showDropdown && scope.searchStr && scope.searchStr.length >= minlength) {
                        initResults();
                        scope.searching = true;
                        searchTimerComplete(scope.searchStr);
                    }
                } else if (which === KEY_ES) {
                    clearResults();
                    scope.$apply(function() {
                        inputField.val(scope.searchStr);
                    });
                } else {
                    if (minlength === 0 && !scope.searchStr) {
                        return;
                    }
                    if ((!scope.searchStr || scope.searchStr === '') && scope.dropdownSearch !== 'true') {
                        scope.showDropdown = false;
                    } else if (scope.searchStr.length >= minlength) {
                        initResults();
                        if (searchTimer) {
                            $timeout.cancel(searchTimer);
                        }
                        scope.searching = true;
                        searchTimer = $timeout(function() {
                            searchTimerComplete(scope.searchStr);
                        }, scope.pause);
                    }
                }
            }

            function dropdownRowOffsetHeight(row) {
                var css = getComputedStyle(row);
                return row.offsetHeight + parseInt(css.marginTop, 10) + parseInt(css.marginBottom, 10);
            }

            function dropdownHeight() {
                return dd.getBoundingClientRect().top + parseInt(getComputedStyle(dd).maxHeight, 10);
            }

            function dropdownRow() {
                return elem[0].querySelectorAll('.autocomplete-row')[scope.currentIndex];
            }

            function dropdownRowTop() {
                return dropdownRow().getBoundingClientRect().top -
                    (dd.getBoundingClientRect().top +
                        parseInt(getComputedStyle(dd).paddingTop, 10));
            }

            function dropdownScrollTopTo(offset) {
                dd.scrollTop = dd.scrollTop + offset;
            }

            function updateInputField() {
                var current = scope.results[scope.currentIndex];
                if (scope.matchClass) {
                    inputField.val(extractTitle(current.originalObject));
                } else {
                    inputField.val(current.title);
                }
            }

            function keydownHandler(event) {
                var which = ie8EventNormalizer(event),
                    row = null,
                    rowTop = null;
                if (which === KEY_EN && scope.results) {
                    if (scope.currentIndex >= 0 && scope.currentIndex < scope.results.length) {
                        event.preventDefault();
                        scope.selectResult(scope.results[scope.currentIndex]);
                    } else {
                        event.preventDefault();
                        $timeout.cancel(searchTimer);
                        getRemoteResults(scope.searchStr);
                    }
                    scope.$apply();
                } else if (which === KEY_DW && scope.results) {
                    event.preventDefault();
                    if ((scope.currentIndex + 1) < scope.results.length && scope.showDropdown) {
                        scope.$apply(function() {
                            scope.currentIndex = scope.currentIndex + 1;
                            updateInputField();
                        });
                        if (isScrollOn) {
                            row = dropdownRow();
                            if (dropdownHeight() < row.getBoundingClientRect().bottom) {
                                dropdownScrollTopTo(dropdownRowOffsetHeight(row));
                            }
                        }
                    }
                } else if (which === KEY_UP && scope.results) {
                    event.preventDefault();
                    if (scope.currentIndex >= 1) {
                        scope.$apply(function() {
                            scope.currentIndex = scope.currentIndex - 1;
                            updateInputField();
                        });
                        if (isScrollOn) {
                            rowTop = dropdownRowTop();
                            if (rowTop < 0) {
                                dropdownScrollTopTo(rowTop - 1);
                            }
                        }
                    } else if (scope.currentIndex === 0) {
                        scope.$apply(function() {
                            scope.currentIndex = -1;
                            inputField.val(scope.searchStr);
                        });
                    }
                } else if (which === KEY_ES) {
                    // This is very specific to IE10/11 #272
                    // without this, IE clears the input text
                    event.preventDefault();
                }
            }

            function checkExactMatch(result, obj, str) {
                var key;
                if (!str) {
                    return false;
                }
                for (key in obj) {
                    if (obj.hasOwnProperty(key)) {
                        if (obj[key].toLowerCase() === str.toLowerCase()) {
                            scope.selectResult(result);
                            return true;
                        }
                    }
                }
                return false;
            }

            function showAll() {
                if (scope.localData) {
                    scope.searching = false;
                    processResults(scope.localData, '');
                } else {
                    scope.searching = true;
                    getRemoteResults('');
                }
            }
            scope.mouseup = function(e) {
                scope.scroll = false;
            };
            scope.mousedown = function(e) {
                scope.scroll = true;
            };
            scope.hideResults = function(e) {
                if ((mousedownOn && (mousedownOn === scope.id + '_dropdown' || mousedownOn.indexOf('autocomplete') >= 0)) || scope.scroll) {
                    mousedownOn = null;
                } else {
                    hideTimer = $timeout(function() {
                        //clearResults();
                        scope.showDropdown = false;
                        scope.$apply(function() {
                            if (scope.searchStr && scope.searchStr.length > 0) {
                                inputField.val(scope.searchStr);
                            }
                        });
                    }, BLUR_TIMEOUT);
                    cancelHttpRequest();
                }
            };
            scope.hoverRow = function(index) {
                scope.currentIndex = index;
            };
            scope.viewAll = function() {
                shareData.sacResults = scope.results;
                shareData.searchStr = scope.searchStr;
                shareData.dataObject = scope.dataObject;
                //console.log(scope);
                $location.path(scope.viewAllUrl);
                //"/auth/goods-services/select-sac"

                //$window.parentScope =scope;
                //$popup = $window.open("/pages/registration/gs-popup.html", "popup", "width=990,height=450,left=20,top=150");
            };
            scope.selectResult = function(result) {
                if (scope.matchClass) {
                    result.title = extractTitle(result.originalObject);
                    result.description = extractValue(result.originalObject, scope.descriptionField);
                }
                if (scope.clearResultAfterSelect === 'true' || scope.clearResultAfterSelect === true) {
                    scope.searchStr = "";
                } else {
                    scope.searchStr = result.description;
                }
                //callOrAssign(result.originalObject);
                clearResults();
                scope.selectedResult = true;
                scope.afterSelect({
                    'result': result.originalObject
                });
            };
            scope.resetField = function() {
                scope.selectedResult = false;
                scope.searchStr = "";
                scope.resetResults();
            };
            scope.inputChangeHandler = function(str) {
                if (str.length < minlength) {
                    cancelHttpRequest();
                    clearResults();
                } else if (str.length === 0 && minlength === 0) {
                    scope.searching = false;
                    showAll();
                }
                return str;
            };
            // check min length
            if (scope.minlength && scope.minlength !== '') {
                minlength = parseInt(scope.minlength, 10);
            }
            // set strings for "Searching..." and "No results"
            scope.textSearching = "Searching..";
            scope.textNoResults = "No Results Found";
            displaySearching = scope.textSearching === 'false' ? false : true;
            displayNoResults = scope.textNoResults === 'false' ? false : true;
            // set max length (default to maxlength deault from html
            scope.maxlength = attrs.maxlength || 10;
            // register events
            inputField.on('keydown', keydownHandler);
            inputField.on('keyup', keyupHandler);
            // set isScrollOn
            $timeout(function() {
                var css = getComputedStyle(dd);
                isScrollOn = css.maxHeight && css.overflowY === 'auto';
            });
        }
        return {
            restrict: 'EA',
            //require: '^?form',
            scope: {
                dataObject: '=',
                id: '@',
                type: '@',
                placeholder: '@',
                remoteUrl: '@',
                titleField: '@',
                descriptionField: '@',
                pause: '@',
                minlength: '@',
                matchClass: '@',
                inputName: '@',
                afterSelect: '&',
                resetResults: '&',
                clearResultAfterSelect: '@',
                localData: '=',
                viewAllUrl: '@',
                showViewAll: '@',
                disableAfterSelect: '@',
                dropdownSearch: '@',
                firstParam: '@',
                secondParam: '@',
                compSelector: '=' //CR#9636 Changes
            },
            templateUrl: function(element, attrs) {
                return attrs.templateUrl || TEMPLATE_URL;
            },
            compile: function(tElement) {
                var startSym = $interpolate.startSymbol(),
                    endSym = $interpolate.endSymbol(),
                    interpolatedHtml;
                if (!(startSym === '{{' && endSym === '}}')) {
                    interpolatedHtml = tElement.html().replace(/\{\{/g, startSym).replace(/\}\}/g, endSym);
                    tElement.html(interpolatedHtml);
                }
                return link;
            }
        };
    }
]);

myApp.directive('autoDropdown', ['$q', '$parse', '$http', '$sce', '$timeout', '$templateCache', '$interpolate', '$window', 'shareData', '$location',
    function($q, $parse, $http, $sce, $timeout, $templateCache, $interpolate, $window, shareData, $location) {
        var KEY_DW = 40,
            KEY_RT = 39,
            KEY_UP = 38,
            KEY_LF = 37,
            KEY_ES = 27,
            KEY_EN = 13,
            MIN_LENGTH = 3,
            BLUR_TIMEOUT = 200,
            TEMPLATE_URL = '/pages/registration/autocompleteGoodsServices.html';
        //ng-blur="hideResults($event)"
        $templateCache.put(TEMPLATE_URL,
            '<div class="autocomplete-holder" data-ng-mouseup="mouseup($event)" data-ng-mousedown="mousedown($event)">' +
            '  <input id="{{id}}_value" name="{{inputName}}" data-ng-model="searchStr" type="text" placeholder="{{placeholder}}"' +
            'data-ng-blur="hideResults($event)"  data-ng-focus="focusHandler()" maxlength="{{maxlength}}" class="form-control" autocapitalize="off" autocorrect="off" autocomplete="off" data-ng-change="inputChangeHandler(searchStr)" data-ng-readonly="disableAfterSelect && selectedResult" data-ng-class="{\'hasclear\':disableAfterSelect}"/><span data-ng-if="disableAfterSelect && searchStr.length > 0 && selectedResult" data-ng-click="resetField()" class="clearer fa fa-close"></span>' +
            '  <div id="{{id}}_dropdown" class="autocomplete-dropdown" ng-show="showDropdown" ng-class="{\'dpdwn\' : !showViewAll && results.length>5 }">' +
            '    <div class="autocomplete-searching" ng-show="searching" ng-bind="textSearching"></div>' +
            '    <div class="autocomplete-searching" ng-show="!searching && (!results || results.length == 0)" ng-bind="textNoResults"></div>' +
            '    <div class="autocomplete-row" ng-repeat="result in results | limitTo: showViewAll ? 5 : results.length" ng-click="selectResult(result)" ' +
            ' ng-mouseenter="hoverRow($index)" ng-class="{\'autocomplete-selected-row\': $index == currentIndex}">' +
            '      <div class="autocomplete-title" ng-if="matchClass && dropdownSearch != \'true\' "  ng-bind-html="result.title"></div>' +
            '      <div class="autocomplete-title" ng-if="!matchClass&& dropdownSearch != \'true\' ">{{ result.title }}</div>' +
            '      <div ng-if="matchClass && result.description && result.description != \'\'" class="autocomplete-desc" ng-bind-html="result.description"></div>' +
            '      <div ng-if="!matchClass && result.description && result.description != \'\'" class="autocomplete-desc">{{result.description}}</div>' +
            '    </div>' +
            '<div class="autocomplete-dropdown-all" ng-show="showDropdown && results.length>5 && showViewAll"><p ng-click="viewAll()"> View All</p></div>' +
            '  </div>' +
            '</div>');

        function link(scope, elem, attrs, ctrl) {
            var inputField = elem.find('input'),
                minlength = MIN_LENGTH,
                searchTimer = null,
                hideTimer, httpCanceller = null,
                dd = elem[0].querySelector('.autocomplete-dropdown'),
                isScrollOn = false,
                mousedownOn = null,
                displaySearching, displayNoResults, $popup;
            scope.currentIndex = null;
            scope.searching = false;
            scope.selectedResult = false;
            if (scope.showViewAll === "true" || scope.showViewAll === true) {
                scope.showViewAll = true;
            } else {
                scope.showViewAll = false;
            }

            function clickoutHandlerForDropdown(event) {
                mousedownOn = null;
                scope.hideResults(event);
                document.body.removeEventListener('click', clickoutHandlerForDropdown);
            }

            // for IE8 quirkiness about event.which
            function ie8EventNormalizer(event) {
                return event.which || event.keyCode;
            }

            function extractValue(obj, key) {
                var keys, result, i;
                if (key) {
                    keys = key.split('.');
                    result = obj;
                    for (i = 0; i < keys.length; i = i + 1) {
                        result = result[keys[i]];
                    }
                } else {
                    result = obj;
                }
                return result;
            }

            function extractTitle(data) {
                return scope.titleField.split(',').map(function(field) {
                    return extractValue(data, field);
                }).join(' ');
            }

            function findMatchString(target, str) {
                var result, matches, re;
                re = new RegExp(str.replace(/[.*+?\^${}()|\[\]\\]/g, '\\$&'), 'i');
                if (!target) {
                    return;
                }
                if (!target.match || !target.replace) {
                    target = target.toString();
                }
                matches = target.match(re);
                if (matches) {
                    result = target.replace(re, '<span class="' + scope.matchClass + '">' + matches[0] + '</span>');
                } else {
                    result = target;
                }
                return $sce.trustAsHtml(result);
            }

            function initResults() {
                scope.showDropdown = displaySearching;
                scope.currentIndex = -1;
                scope.results = [];
            }

            function clearResults() {
                scope.showDropdown = false;
                scope.results = [];
                if (dd) {
                    dd.scrollTop = 0;
                }
            }

            function processResults(responseData, str) {
                var i, description, text, formattedText, formattedDesc;
                if (responseData && responseData.length > 0) {
                    scope.results = [];
                    for (i = 0; i < responseData.length; i = i + 1) {
                        if (scope.titleField && scope.titleField !== '') {
                            text = formattedText = extractTitle(responseData[i]);
                        }
                        description = '';
                        if (scope.descriptionField) {
                            description = formattedDesc = extractValue(responseData[i], scope.descriptionField);
                        }
                        if (scope.matchClass) {
                            formattedText = findMatchString(text, str);
                            formattedDesc = findMatchString(description, str);
                        }
                        scope.results[scope.results.length] = {
                            title: formattedText,
                            description: formattedDesc,
                            originalObject: responseData[i]
                        };
                    }
                } else {
                    scope.results = [];
                }
                if (scope.results.length === 0 && !displayNoResults) {
                    scope.showDropdown = false;
                } else {
                    scope.showDropdown = true;
                }
            }

            function cancelHttpRequest() {
                if (httpCanceller) {
                    httpCanceller.resolve();
                }
            }

            function getLocalResults(str) {
                //console.log("local results")
                var i, match, s, value, matches, searchFields = [];
                searchFields.push(scope.titleField);
                searchFields.push(scope.descriptionField);
                matches = [];
                for (i = 0; i < scope.localData.length; i = i + 1) {
                    match = false;
                    for (s = 0; s < searchFields.length; s = s + 1) {
                        value = extractValue(scope.localData[i], searchFields[s]) || '';
                        match = match || (value.toString().toLowerCase().indexOf(str.toString().toLowerCase()) >= 0);
                    }

                    if (match) {
                        matches[matches.length] = scope.localData[i];
                    }
                }
                return matches;
            }

            function getRemoteResults(str) {
                if (str === "" || str === undefined) {
                    scope.searching = false;
                    return;
                }
                var params = {
                        params: {
                            "q": str
                        }
                    },
                    url = scope.remoteUrl;
                cancelHttpRequest();
                httpCanceller = $q.defer();
                params.timeout = httpCanceller.promise;
                $http.get(url + str + "?" + scope.catName)
                    //$http.get(url + str)
                    .success(function(responseData) {
                        scope.searching = false;
                        processResults(extractValue(responseData), str);
                    }).error(function(err) {
                        scope.searching = false;
                        //console.log("Error");
                    });
            }

            function searchTimerComplete(str) {
                if ((!str || str.length < minlength) && scope.dropdownSearch !== 'true') {
                    return;
                }
                if (scope.localData) {
                    setTimeout(function() {
                        scope.$apply(function() {
                            var matches = getLocalResults(str);
                            scope.searching = false;
                            processResults(matches, str);
                        });
                    });
                } else {
                    getRemoteResults(str);
                }
            }
            scope.focusHandler = function() {
                if (!scope.showDropdown && scope.dropdownSearch === 'true') {
                    initResults();
                    scope.searchStr = "";
                    scope.searching = true;
                    searchTimerComplete(scope.searchStr);
                }
            };

            function keyupHandler(event) {
                var which = ie8EventNormalizer(event);
                if (which === KEY_LF || which === KEY_RT) {
                    return;
                }
                if (which === KEY_UP || which === KEY_EN) {
                    event.preventDefault();
                } else if (which === KEY_DW) {
                    event.preventDefault();
                    if (!scope.showDropdown && scope.searchStr && scope.searchStr.length >= minlength) {
                        initResults();
                        scope.searching = true;
                        searchTimerComplete(scope.searchStr);
                    }
                } else if (which === KEY_ES) {
                    clearResults();
                    scope.$apply(function() {
                        inputField.val(scope.searchStr);
                    });
                } else {
                    if (minlength === 0 && !scope.searchStr) {
                        return;
                    }
                    if ((!scope.searchStr || scope.searchStr === '') && scope.dropdownSearch !== 'true') {
                        scope.showDropdown = false;
                    } else if (scope.searchStr.length >= minlength) {
                        initResults();
                        if (searchTimer) {
                            $timeout.cancel(searchTimer);
                        }
                        scope.searching = true;
                        searchTimer = $timeout(function() {
                            searchTimerComplete(scope.searchStr);
                        }, scope.pause);
                    }
                }
            }

            function dropdownRowOffsetHeight(row) {
                var css = getComputedStyle(row);
                return row.offsetHeight + parseInt(css.marginTop, 10) + parseInt(css.marginBottom, 10);
            }

            function dropdownHeight() {
                return dd.getBoundingClientRect().top + parseInt(getComputedStyle(dd).maxHeight, 10);
            }

            function dropdownRow() {
                return elem[0].querySelectorAll('.autocomplete-row')[scope.currentIndex];
            }

            function dropdownRowTop() {
                return dropdownRow().getBoundingClientRect().top -
                    (dd.getBoundingClientRect().top +
                        parseInt(getComputedStyle(dd).paddingTop, 10));
            }

            function dropdownScrollTopTo(offset) {
                dd.scrollTop = dd.scrollTop + offset;
            }

            function updateInputField() {
                var current = scope.results[scope.currentIndex];
                if (scope.matchClass) {
                    inputField.val(extractTitle(current.originalObject));
                } else {
                    inputField.val(current.title);
                }
            }

            function keydownHandler(event) {
                var which = ie8EventNormalizer(event),
                    row = null,
                    rowTop = null;
                if (which === KEY_EN && scope.results) {
                    if (scope.currentIndex >= 0 && scope.currentIndex < scope.results.length) {
                        event.preventDefault();
                        scope.selectResult(scope.results[scope.currentIndex]);
                    } else {
                        event.preventDefault();
                        $timeout.cancel(searchTimer);
                        getRemoteResults(scope.searchStr);
                    }
                    scope.$apply();
                } else if (which === KEY_DW && scope.results) {
                    event.preventDefault();
                    if ((scope.currentIndex + 1) < scope.results.length && scope.showDropdown) {
                        scope.$apply(function() {
                            scope.currentIndex = scope.currentIndex + 1;
                            updateInputField();
                        });
                        if (isScrollOn) {
                            row = dropdownRow();
                            if (dropdownHeight() < row.getBoundingClientRect().bottom) {
                                dropdownScrollTopTo(dropdownRowOffsetHeight(row));
                            }
                        }
                    }
                } else if (which === KEY_UP && scope.results) {
                    event.preventDefault();
                    if (scope.currentIndex >= 1) {
                        scope.$apply(function() {
                            scope.currentIndex = scope.currentIndex - 1;
                            updateInputField();
                        });
                        if (isScrollOn) {
                            rowTop = dropdownRowTop();
                            if (rowTop < 0) {
                                dropdownScrollTopTo(rowTop - 1);
                            }
                        }
                    } else if (scope.currentIndex === 0) {
                        scope.$apply(function() {
                            scope.currentIndex = -1;
                            inputField.val(scope.searchStr);
                        });
                    }
                } else if (which === KEY_ES) {
                    // This is very specific to IE10/11 #272
                    // without this, IE clears the input text
                    event.preventDefault();
                }
            }

            function checkExactMatch(result, obj, str) {
                var key;
                if (!str) {
                    return false;
                }
                for (key in obj) {
                    if (obj.hasOwnProperty(key)) {
                        if (obj[key].toLowerCase() === str.toLowerCase()) {
                            scope.selectResult(result);
                            return true;
                        }
                    }
                }
                return false;
            }

            function showAll() {
                if (scope.localData) {
                    scope.searching = false;
                    processResults(scope.localData, '');
                } else {
                    scope.searching = true;
                    getRemoteResults('');
                }
            }
            scope.mouseup = function(e) {
                scope.scroll = false;
            };
            scope.mousedown = function(e) {
                scope.scroll = true;
            };
            scope.hideResults = function(e) {
                if ((mousedownOn && (mousedownOn === scope.id + '_dropdown' || mousedownOn.indexOf('autocomplete') >= 0)) || scope.scroll) {
                    mousedownOn = null;
                } else {
                    hideTimer = $timeout(function() {
                        //clearResults();
                        scope.showDropdown = false;
                        scope.$apply(function() {
                            if (scope.searchStr && scope.searchStr.length > 0) {
                                inputField.val(scope.searchStr);
                            }
                        });
                    }, BLUR_TIMEOUT);
                    cancelHttpRequest();
                }
            };
            scope.hoverRow = function(index) {
                scope.currentIndex = index;
            };
            scope.viewAll = function() {
                shareData.sacResults = scope.results;
                shareData.searchStr = scope.searchStr;
                shareData.dataObject = scope.dataObject;
                //console.log(scope);
                $location.path(scope.viewAllUrl);
                //"/auth/goods-services/select-sac"

                //$window.parentScope =scope;
                //$popup = $window.open("/pages/registration/gs-popup.html", "popup", "width=990,height=450,left=20,top=150");
            };
            scope.selectResult = function(result) {
                if (scope.matchClass) {
                    result.title = extractTitle(result.originalObject);
                    result.description = extractValue(result.originalObject, scope.descriptionField);
                }
                if (scope.clearResultAfterSelect === 'true' || scope.clearResultAfterSelect === true) {
                    scope.searchStr = "";
                } else {
                    scope.searchStr = result.description;
                }
                //callOrAssign(result.originalObject);
                clearResults();
                scope.selectedResult = true;
                scope.afterSelect({
                    'result': result.originalObject
                });
            };
            scope.resetField = function() {
                scope.selectedResult = false;
                scope.searchStr = "";
                scope.resetResults();
            };
            scope.inputChangeHandler = function(str) {
                if (str.length < minlength) {
                    cancelHttpRequest();
                    clearResults();
                } else if (str.length === 0 && minlength === 0) {
                    scope.searching = false;
                    showAll();
                }
                return str;
            };
            // check min length
            if (scope.minlength && scope.minlength !== '') {
                minlength = parseInt(scope.minlength, 10);
            }
            // set strings for "Searching..." and "No results"
            scope.textSearching = "Searching..";
            scope.textNoResults = "No Results Found";
            displaySearching = scope.textSearching === 'false' ? false : true;
            displayNoResults = scope.textNoResults === 'false' ? false : true;
            // set max length (default to maxlength deault from html
            scope.maxlength = attrs.maxlength || 10;
            // register events
            inputField.on('keydown', keydownHandler);
            inputField.on('keyup', keyupHandler);
            // set isScrollOn
            $timeout(function() {
                var css = getComputedStyle(dd);
                isScrollOn = css.maxHeight && css.overflowY === 'auto';
            });
        }
        return {
            restrict: 'EA',
            //require: '^?form',
            scope: {
                dataObject: '=',
                id: '@',
                type: '@',
                searchStr: '=',
                placeholder: '@',
                remoteUrl: '@',
                catName: '@',
                titleField: '@',
                descriptionField: '@',
                pause: '@',
                minlength: '@',
                matchClass: '@',
                inputName: '@',
                afterSelect: '&',
                resetResults: '&',
                clearResultAfterSelect: '@',
                localData: '=',
                viewAllUrl: '@',
                showViewAll: '@',
                disableAfterSelect: '@',
                dropdownSearch: '@'
            },
            templateUrl: function(element, attrs) {
                return attrs.templateUrl || TEMPLATE_URL;
            },
            compile: function(tElement) {
                var startSym = $interpolate.startSymbol(),
                    endSym = $interpolate.endSymbol(),
                    interpolatedHtml;
                if (!(startSym === '{{' && endSym === '}}')) {
                    interpolatedHtml = tElement.html().replace(/\{\{/g, startSym).replace(/\}\}/g, endSym);
                    tElement.html(interpolatedHtml);
                }
                return link;
            }
        };
    }
]);

myApp.directive('attachEvc', ['ajax', '$compile', '$timeout', 'utilFunctions', '$filter', 'shareData', function(ajax, $compile, $timeout, utilFunctions, $filter, shareData) {
    function link(scope, elem, attrs) {
        var isUnRegApplCancel = false; // CR-28913B Code changes
        scope.submit = function() {
            // CR-28913B Code changes starts
            if (scope.submitCk()) {
                if (window.location.pathname == '/services/auth/cancelunregappl') {
                    if (shareData.udata.utype === 'RF' || shareData.udata.utype === 'AR') {
                        var conf = utilFunctions.createDialogue({
                            "type": "Warning",
                            "title": "Warning",
                            "message": "Do you want to proceed for cancellation? Please note that once cancelled, you will not be able to reactivate this specific ID.",
                            "callback": "confirmFunction",
                            "ok_btn_title": "Yes",
                            "cancel_btn_title": "No"
                        });
                    } else {
                        var conf = utilFunctions.createDialogue({
                            "type": "Warning",
                            "title": "Warning",
                            "message": "Do you want to proceed for cancellation? Please note that once cancelled, you will not be able to reactivate the user.",
                            "callback": "confirmFunction",
                            "ok_btn_title": "Yes",
                            "cancel_btn_title": "No"
                        });
                    }

                    $('body').append($compile(conf)(scope));
                    $("#confirmDlg").modal('show');

                    scope.confirmFunction = function() {
                        scope.afterConfirmation();
                    };
                } else {
                    //checking form completion
                    scope.callEVC();
                }
            }
        };
        scope.afterConfirmation = function() {
            utilFunctions._destroyDialogue();
            isUnRegApplCancel = true;
            scope.callEVC();
        };
        // CR-28913B Code changes ends

        //changing button label
        if (scope.formvalue) {
            scope.btnValue = scope.formvalue;
        } else {
            scope.btnValue = "Submit with EVC";
        }


        scope.setErr = function(msg, type) {
            switch (type) {
                case "error":
                    scope.errtype = "danger";
                    break;
                case "warning":
                    scope.errtype = "warning";
                    break;
                case "success":
                    scope.errtype = "success";
                    break;
            }
            if (msg == "") {
                delete scope.err;
            } else {
                scope.err = msg;
            }
        };
        scope.submitEVC = function() {
            if (scope.otpAttemptLocked) {
                scope.setErr('Maximum OTP verification attempts exceeded. Please generate a new OTP.', 'error');
                return;
            }
            if (!scope.otp || scope.otp == '') {
                scope.setErr("Please enter OTP", 'error');
                return;
            } else if (!/^[a-zA-Z0-9]{6}$/.test(scope.otp)) {
                scope.setErr("Invalid OTP entered", 'error');
                return;
            } else {
                scope.setErr("");
            }
            ajax.post(scope.signUrl, {
                "otp": scope.otp,
                "dataToSign": scope.rPayload,
                "formType": scope.formType,
                "tranId": scope.msg,
                "userId": scope.tranId,
                "stateCd": scope.stCode,
                "uuid": scope.uuid
            }, {}, function() {
                scope.setErr("Please wait, validating OTP..", 'warning');
            }).then(function(resp) {
                if (resp.errorCd == "400" || resp.errors == "FO8001" || resp.errors == "400") {
                    scope.otp = "";
                    scope.hadWrongOtpAttempt = true;
                    scope.otpAttemptCount++;
                    var remaining = 3 - scope.otpAttemptCount;
                    if (remaining <= 0) {
                        scope.otpAttemptLocked = true;
                        scope.setErr('Maximum OTP verification attempts exceeded. Please generate a new OTP.', 'error');
                    } else {
                        scope.setErr('Enter valid OTP. Only ' + remaining + ' attempt(s) remaining.', 'error');
                    }
                } else {
                    scope.reset();
                    scope.callBack({
                        'data': resp
                    });
                }
            }, function(err) {
                // HTTP 400 = wrong OTP — track attempts; keep modal open
                // Other errors (500, network) — close modal
                if (err && err.code === 400) {
                    scope.otp = "";
                    scope.hadWrongOtpAttempt = true;
                    scope.otpAttemptCount++;
                    var remaining = 3 - scope.otpAttemptCount;
                    if (remaining <= 0) {
                        scope.otpAttemptLocked = true;
                        scope.setErr('Maximum OTP verification attempts exceeded. Please generate a new OTP.', 'error');
                    } else {
                        scope.setErr('Enter valid OTP. Only ' + remaining + ' attempt(s) remaining.', 'error');
                    }
                } else {
                    scope.reset();
                    scope.setErr("Unable to submit form. Please try again.", 'error');
                }
            })
        };
        scope.reset = function() {
            scope.otp = "";
            $("#otpPrompt").modal('hide');
            $(".modal-backdrop").remove();
            scope.counterSec = "";
            scope.stopTimer = "Y";
            var timer = $timeout(function() {
                $scope.show = false;
            }, 2000);
            $timeout.cancel(timer);

            if (scope.refreshCaptcha) {
                scope.refreshCaptcha();
                scope.captchaValue = null;
            }
        };

        scope.countdown30sec = function() {

            if (scope.stopTimer == 'Y') {
                return;
            }
            if (scope.counter > 0) {
                scope.resendDisable = true;
                $timeout(function() {
                    scope.counter--;
                    scope.counter = (scope.counter < 10) ? '0' + scope.counter.toString() : scope.counter.toString();
                    scope.counterSec = scope.counter + "S";
                    scope.countdown30sec();
                }, 1000);
            } else {
                if (resendButtonCount >= 4) {
                    scope.resendDisable = true;
                } else {
                    scope.resendDisable = false;
                    scope.counter = 31;
                }
            }
        };
        //Resend button 
        scope.counter = 31;
        var resendButtonCount = 1;
        scope.resendDisable = true;
        // CWE-307: OTP brute force protection
        scope.otpAttemptCount = 0;
        scope.otpAttemptLocked = false;
        // Track if VERIFY was clicked with wrong OTP (server invalidates OTP on any verify attempt)
        scope.hadWrongOtpAttempt = false;
        scope.countdown = function() {
            resendButtonCount++;
            // Save flag before resetting — server invalidates OTP on any VERIFY attempt
            var wasWrongAttempt = scope.hadWrongOtpAttempt;
            // Reset OTP attempt state on resend
            scope.otpAttemptCount = 0;
            scope.otpAttemptLocked = false;
            scope.hadWrongOtpAttempt = false;
            if (resendButtonCount >= 1 && resendButtonCount <= 4) {
                if (wasWrongAttempt) {
                    // Resend endpoint fails after wrong VERIFY (OTP consumed server-side)
                    // Generate a completely fresh OTP via sendotp instead
                    scope.callEVC();
                    return;
                }
                scope.countdown30sec();
                var resendUrl = "/services2/auth/dscevc/resend";
                ajax.post(resendUrl, {
                    "otp": scope.otp,
                    "dataToSign": scope.rPayload,
                    "formType": scope.formType,
                    "userId": scope.tranId,
                    "stateCd": scope.stCode,
                    "otpValidityTime": scope.validityOtp,
                    "tranId": scope.tranId,
                    "userName": scope.username,
                    "email": scope.email,
                    "mobNo": scope.mobileno,
                    "captcha": scope.captchaValue,
                    "uuid": scope.uuid
                }).then(function(response) {
                    $().blockPage(false);
                    if (response.stscd == "1") {

                    } else if (response.errorCd == 'DSCEVC502') {
                        response = {
                            errorCd: "DSCEVC502",
                            stscd: "0",
                            message: "Your OTP is expired please try again"
                        };
                        scope.reset();
                        scope.callBack({
                            'data': response
                        });
                    } else {
                        response = {
                            errorCd: "DSCEVC502",
                            stscd: "0",
                            message: "OTP could not be generated please try again."
                        };
                        scope.reset();
                        scope.callBack({
                            'data': response
                        });
                    }
                }, function() {
                    scope.setErr("OTP could not be generated please try again.", 'error');
                })

            } else {
                scope.resendDisable = false;
            }
        };

        scope.callEVC = function() {
            // Reset OTP attempt state for fresh OTP
            scope.otpAttemptCount = 0;
            scope.otpAttemptLocked = false;
            scope.hadWrongOtpAttempt = false;
            if (scope.formType == 'GSTR4X' || scope.formType == 'GSTR4' || scope.formType == 'GSTR9C' || scope.formType == 'GSTR10' || scope.formType == 'GSTR9' || scope.formType == 'GSTR9A' || scope.formType == 'GSTR7' || scope.formType == 'GSTR8' || scope.formType == 'CMP08' || scope.formType == 'GSTR6' || scope.formType == 'GSTR5' || scope.formType == 'Returns' || scope.formType == 'UnblockGstin') {

            } else {
                $('.resenfun').hide();

            }
            scope.validityOtp = "";
            resendButtonCount = 1;
            scope.counter = 0;
            scope.counterSec = "00s";
            scope.stopTimer = "N"
            scope.resendDisable = true;
            if (scope.email) {
                scope.emailsend = scope.email.substr(0, 1) + utilFunctions.maskString(scope.email.substr(1, scope.email.indexOf("@") - 2), 'prepend') + scope.email.substr(scope.email.indexOf("@") - 1, scope.email.length);

            }
            if (scope.mobileno) {
                scope.mobile = scope.mobileno.substr(0, 2) + utilFunctions.maskString(scope.mobileno.substr(2, 6), 'prepend') + scope.mobileno.substr(8, 10);

            }


            $("#otpPrompt").modal({
                show: true,
                backdrop: 'static'
            });
            $timeout(function() {
                $("#otpinput").focus();
            }, 400);
            ajax.post(scope.otpUrl, {
                "formType": scope.formType,
                "tranId": scope.tranId,
                "userName": scope.username,
                "email": scope.email,
                "mobNo": scope.mobileno,
                "stateCd": scope.stCode,
                "captcha": scope.captchaValue,
                "uuid": scope.uuid
            }, {}, function() {
                scope.setErr("Please wait, generating OTP..", 'warning');
            }).then(function(resp) {
                resendButtonCount = 1;
                scope.counter = 31;
                scope.countdown30sec();
                if (resp.data) {
                    scope.validityOtp = resp.data;
                }
                if (resp.stscd && resp.stscd == "1") {
                    if (scope.formType == 'GSTR4X' || scope.formType == 'GSTR4' || scope.formType == 'GSTR9C' || scope.formType == 'GSTR10' || scope.formType == 'GSTR9' || scope.formType == 'GSTR9A' || scope.formType == 'GSTR7' || scope.formType == 'GSTR8' || scope.formType == 'CMP08' || scope.formType == 'GSTR6' || scope.formType == 'GSTR5' || scope.formType == 'EINV-EXMPT' || scope.formType == 'Returns' || scope.formType == 'UnblockGstin') {
                        if (!scope.mobileno || scope.mobileno == '' || scope.mobileno == undefined) {
                            scope.setErr("One-Time Password (OTP) has been sent to your registered email ID " + scope.emailsend + " registered at the GST portal", 'success');

                        } else {
                            scope.setErr("One-Time Password (OTP) has been sent to your registered email ID " + scope.emailsend + " and mobile no. " + scope.mobile + ". OTP is Valid Till " + scope.validityOtp + " ", 'success');
                        }
                    } else {
                        $('.resenfun').hide();
                        //CR#28913-B Code changes starts
                        if (isUnRegApplCancel) {
                            scope.setErr("OTP has been sent to your Email and Mobile number registered at the GST portal", 'success');
                        } else {
                            if (!scope.mobileno || scope.mobileno == '' || scope.mobileno == undefined) {
                                scope.setErr("OTP has been sent to your Email registered at the GST portal", 'success');
                            } else {
                                scope.setErr("OTP has been sent to your Email and Mobile number registered at the GST portal", 'success');
                            }
                        }
                        //CR#28913-B Code changes ends						
                    }


                    scope.msg = resp.message;
                } else if (resp.stscd === "SWEB_9000") {
                    scope.captchaError = true;
                    scope.captchaValue = null;
                    scope.reset();
                } else if (resp.stscd === "0") {
                    scope.reset();
                    scope.setErr("OTP could not be generated please try again.", 'error');
                } else {
                    scope.setErr("OTP could not be generated please try again.", 'error');
                }
            }, function(err) {
                scope.setErr("Unable to generate OTP. Please try again.", 'error');
            });
        };
    }
    return {
        restrict: 'A',
        scope: {
            "signUrl": "@",
            "otpUrl": "@",
            "rPayload": "@",
            "callBack": "&",
            "submitCk": "&",
            "formType": "@",
            "tranId": "@",
            "username": "@",
            "email": "@",
            "mobileno": "@",
            "stCode": "@",
            "uuid": "@",
            "captchaValue": "=",
            "captchaError": "=",
            "refreshCaptcha": "&",
            "formvalue": "@"
        },
        compile: function(tElement) {
            return link;
        },
        template: function(ele, attrs, scope) {
            return "<button type='button' title='{{btnValue}}' class='btn btn-primary' data-ng-click='submit()'>{{btnValue}}</button><div id='otpPrompt' class='modal fade text-left' role='dialog'><div class='modal-dialog'><div class='modal-content'><div class='modal-header'><h4 class='modal-title'>Validate One Time Password (OTP)</h4></div><div class='modal-body'><div class='alert alert-{{errtype}} rowtp-mar' data-ng-if='err'><p data-ng-bind='err'></p></div><label class='reg'>Enter One Time Password (OTP)</label><form novalidate><input type='password' name='otp' id='otpinput' class='form-control upper-input' data-capitalize='' data-ng-model='otp' maxlength='6' autofocus></form></div><div class='modal-footer'><button type='button' class='btn btn-default' data-ng-click='reset()'>Cancel</button><button type='button' data-ng-click='submitEVC()' data-ng-disabled='otpAttemptLocked' class='btn btn-primary'>Verify</button> <button type='button' class='btn btn-primary resenfun' data-ng-disabled='resendDisable' data-ng-click='countdown()'>RESEND OTP</button><p class='btn btn-default resenfun' data-ng-bind='counterSec'> </p></div><div class='row'style='padding: 15px;margin-top: -25px !important;' ><div class='col-sm-12 xs-12 resenfun'><label class='reg'>If you do not receive the OTP within 30 seconds, please click \"RESEND OTP\" button to request same OTP again. Resend request can be made maximum three times.</label></div></div></div></div></div>";
        }
    };
}]);
myApp.directive("attachEsign", ['ajax', 'utilFunctions', '$compile', 'shareData', '$location', '$timeout', function(ajax, utilFunctions, $compile, shareData, $location, $timeout) {
    function esign(scope, elem, attrs) {
        scope.reset = function() {
            scope.service = false;
            scope.submitForm = false;
            delete scope.provid;
            delete scope.isAgreed;
            scope.setErr("");
            $('#serviceselect').modal('hide');
        }
        scope.validateForm = function() {
            if (scope.submitCk()) {
                scope.reset();
                scope.aadharmodal();
            }
        };
        scope.provdecl = function(data) {
            scope.setErr("");
            scope.nprovider = data;
        };
        scope.setErr = function(msg, type) {
            switch (type) {
                case "error":
                    scope.errtype = "danger";
                    break;
                case "warning":
                    scope.errtype = "warning";
                    break;
                case "success":
                    scope.errtype = "success";
                    break;
            }
            if (!msg || msg == "") {
                delete scope.err;
            } else {
                scope.err = msg;
            }
        };
        scope.otpGen = function() {
            if (!scope.provid || scope.provid == '') {
                scope.setErr("Service Provider is mandatory", 'error');
                return;
            } else if (!scope.isAgreed || scope.isAgreed == '') {
                scope.setErr("Kindly accept the declaration to proceed", 'error');
                return;
            } else {
                scope.setErr("");
            }
            var params = {
                "aadhaarNo": scope.aadharNumber,
                "isAgreed": scope.isAgreed,
                "provider": scope.provid,
                "formType": scope.formType,
                "intTransId": scope.tranId
            }
            ajax.post(scope.otpUrl, params, {}, function() {
                $().blockPage(true);
                scope.setErr("Please wait...", 'warning');
            }, function() {
                $().blockPage(false);
            }).then(function(response) {
                scope.otpcode = '';
                if (response.stscd == "1" || response.status == "1") {
                    scope.submitForm = true;
                    scope.service = false;
                    scope.modalHeader = 'Verify Aadhaar OTP';
                    scope.setErr("");
                    $timeout(function() {
                        $('#user_name').focus();
                    }, 100);
                } else {
                    $().blockPage(false);
                    scope.setErr(response.message, 'error');
                    if (response.errorDetail) scope.setErr(response.errorDesc, 'error');
                }
            }, function() {
                $().blockPage(false);
                scope.setErr("Unable to generate OTP. Please try again.", 'error');
            });
        }
        elem.bind("keydown keypress", function(event) {
            if (event.which === 13) {
                event.preventDefault();
            }
        });
        scope.continueotp = function() {
            if (!scope.otpcode || scope.otpcode == '') {
                scope.setErr("Please enter OTP", 'error');
                return;
            } else {
                scope.setErr("");
            }
            var param = {
                "provider": scope.provid,
                "otp": scope.otpcode,
                "aadhaarNo": scope.aadharNumber,
                "dataToSign": scope.rPayload,
                "formType": scope.formType,
                "intTransId": scope.tranId
            };
            ajax.post(scope.esignSubmit, param, {}, function() {
                $().blockPage(true);
                scope.setErr("Please wait...", 'warning');
            }, function() {
                $().blockPage(false);
            }).then(function(response) {
                if (response.stscd == "0" || response.status == "0") {
                    scope.setErr(response.message || 'Unable to submit form. Please try again.', 'error');
                    if (response.errorDetail) {
                        if (response.errorDetail.errorCd == 'K-100') {
                            scope.setErr("Invalid OTP. Kindly enter valid OTP.", 'error');
                        } else {
                            scope.setErr("Unable to submit form. Please try again.", 'error');
                        }
                    }
                } else {
                    $().blockPage(false);
                    scope.reset();
                    scope.callBack();
                }
            }, function() {
                //error handling
                $().blockPage(false);
                scope.reset();
                scope.callBack();
                scope.setErr("Unable to submit form. Please try again.", 'error');
            });
        }
        scope.destroyDialg = function() {
            utilFunctions._destroyDialogue();
        }
        scope.aadharmodal = function() {
            if (scope.aadharNumber !== '') {
                $('#serviceselect').modal('show');
                scope.service = true;
                scope.modalHeader = 'Service Provider';
            } else {
                //error handling
                var errMsg = utilFunctions.createDialogue({
                    "type": "Warning",
                    "title": "Warning",
                    "message": "Please Update Aadhaar",
                    "callback": "destroyDialg()",
                    "ok_btn_title": "Ok",
                    "cancel_btn_title": "Cancel"
                });
                $('body').append($compile(errMsg)(scope));
                $("#confirmDlg").modal('show');
            }
        }
    }
    return {
        restrict: 'A',
        scope: {
            "submitCk": "&",
            "rPayload": "@",
            "aadharNumber": "=",
            "otpUrl": "=",
            "esignSubmit": "=",
            "callBack": "&",
            "provider": "=",
            "formType": "@",
            "tranId": "@"
        },
        compile: function(tElement) {
            return esign;
        },
        template: "<button class='btn btn-primary' ng-click='validateForm()' data-ng-disabled='!aadharNumber || aadharNumber==\"\"'>Submit with E-signature</button><div id='serviceselect' class='modal fade' role='dialog' data-backdrop='static'><div class='modal-dialog modal-md'><div class='modal-content'><div class='modal-header'><h4 class='modal-title text-center' data-ng-bind='modalHeader'></h4></div><div class='modal-body'><div class='row' style='background-color:white'><div class='col-sm-12 text-left'><div class='radio-order' data-ng-show='service'><label class='reg m-cir'>Please select Service Provider</label><div data-ng-repeat='prov in provider'><input type='radio' name='sprovider' class='form-control' id='{{prov.c}}' data-ng-click='provdecl(prov.n)' value='{{prov.c}}' data-ng-model='$parent.provid'><label for='{{prov.c}}'>{{prov.n}}</label></div><div class='text-justify' data-ng-show='provid'><input type='checkbox' class='chkbx' id='decl' name='decl' data-ng-model='isAgreed' data-radio-chkbx='' data-ng-click='setErr()'><label for='decl'>I hereby agree to authenticate myself using AADHAAR through <span ng-bind='nprovider'></span> e-sign services and affix my digital signature generated through eSign services provided by <span ng-bind='nprovider'></span> on the enrolment application form.</label></div></div><div data-ng-show='submitForm'><p class='text-justify'>OTP has been sent to your mobile number and email address registered with AADHAAR. Please provide your OTP.</p><input class='form-control' id='user_name' type='text' name='user_name' data-capitalize='' ng-model='otpcode' ng-change='setErr()' maxlength='6' autofocus></div><div class='alert alert-{{errtype}} rowtp-mar' data-ng-if='err'><p data-ng-bind='err'></p></div></div></div></div><div class='modal-footer'><button type='button' class='btn btn-default' type='button' data-dismiss='modal' id='closeModel'>Cancel</button><button type='button' class='btn btn-primary' type='button' data-ng-click='otpGen()' data-ng-if='service'>Continue</button><button type='button' class='btn btn-primary' type='button' data-ng-click='continueotp()' data-ng-if='submitForm'>Submit</button></div></div></div></div>"
    };
}]);
myApp.directive("videoPlayer", ["$compile", function($compile) {
    function link(scope, elem, attrs) {
        scope.toggleVideo = function() {
            scope.toggleToVideo = true;
            setTimeout(function() {
                var vid = document.getElementById("myVideo");
                vid.src = "https:" + scope.videoUrl;
                vid.play();
            })
        }
    }
    return {
        restrict: 'E',
        scope: {
            "posterUrl": "@",
            "videoUrl": "@",
            "height": "@",
            "width": "@",
            "class": "@"
        },
        compile: function(tElement) {
            return link;
        },
        template: '<div data-ng-if="!toggleToVideo" class="video-img-container {{class}}" data-ng-click="toggleVideo()"><img ng-src="https:{{posterUrl}}" width="{{width}}" height="{{height}}"/><div class="video-img-i-container"><i class="fa player-play fa-youtube-play fa-5x"></i></div></div><video data-ng-if="toggleToVideo" id="myVideo" controls controlsList="nodownload" preload="metadata" width="{{width}}" height="{{height}}">Your browser does not support the video tag.</video>'
    };
}])
myApp.directive('attachDsc', ['ajax', 'utilFunctions', '$compile', '$timeout',
    function(ajax, utilFunctions, $compile, $timeout) {

        function link(scope, elem, attrs) {
            //console.log("inside directive")
            scope.validateForm = function() {
                if (scope.submitCk()) {
                    //alert()
                    scope.callDSC();
                }
                utilFunctions._destroyDialogue();
            };
            scope.callDSC = function() {
                scope.waitMessage = "Connecting..";
                scope.resClass = "alert-warning";
                scope.disableEle = true;
                scope.loadingEle = true;
                scope.dscAction = function(dhash) {
                    scope.signData = "action=sign" +
                        "\ntobesigned=" + dhash +
                        "\npanNo=" + scope.panAuth +
                        "\nsigntype=1" +
                        "\nexpirycheck=true" +
                        "\nissuername=" +
                        "\ncertclass=2|3" +
                        "\ncerttype=DSC" +
                        "\ncertdetails=";
                    scope.connection.send(scope.signData);
                    scope.connection.onmessage = function(resp) {
                        if (resp.data === "signing canceled" || resp.data === "signing failed") {
                            $().blockPage(false);
                            //console.log("WebSocket Closed");
                            scope.$apply(function() {
                                scope.setError("Signing Cancelled");
                            });

                            if (scope.refreshCaptcha) {
                                scope.refreshCaptcha();
                                scope.captchaValue = null;
                            }
                        } else if (resp.data.indexOf("status = success") > -1) {
                            //console.log("Opened");
                            $().blockPage(false);
                        } else {
                            if (resp.data.substring(11, (resp.data.indexOf("SerialNo") - 1)) != "") {
                                var params = {
                                    "hContent": dhash,
                                    "emSignData": resp.data.substring(11, (resp.data.indexOf("SerialNo") - 1)),
                                    "pan": scope.panAuth,
                                    "refNum": Math.floor((Math.random() * 10000)),
                                    "formJson": scope.rPayload,
                                    "stateCd": scope.stCode,
                                    "uuid": scope.uuid
                                };
                                ajax.post(scope.signUrl, params, {}, function() {
                                    scope.waitMessage = "Please wait..";
                                    scope.resClass = "alert-warning";
                                    $().blockPage(true);
                                }).then(function(response) {
                                    $().blockPage(false);
                                    if (response.stscd === "SUCCESS") {
                                        //console.log("success");
                                        scope.waitMessage = response.message;
                                        scope.resClass = "alert-success";
                                        scope.disableEle = true;
                                        scope.successCallBack({
                                            'data': response
                                        });
                                    } else {
                                        scope.setError(response.message);
                                    }
                                }, function() {
                                    scope.setError("We are facing technical issues. Please try again");
                                });
                            } else {
                                scope.setError("Sorry, No valid digital signatures found. Please try again");
                            }
                        }
                    };
                };
                scope.setError = function(msg) {
                    $().blockPage(false);
                    $timeout(function() {
                        scope.waitMessage = msg || "System error occured.";
                        scope.disableEle = false;
                        scope.resClass = "alert-danger";
                    }, 100);
                };
                ajax.post(scope.userAuth, {
                    "pan": scope.panAuth,
                    "captcha": scope.captchaValue
                }, {}, function() {
                    $().blockPage(true);
                    scope.waitMessage = "Connecting to server";
                }).then(function(data) {
                    if (data.stscd === "FAILURE") {
                        scope.waitMessage = "The DSC you are trying to affix is not registered on the portal. Please use another DSC which is already registered or register the new DSC and then affix it.";
                        scope.disableEle = false;
                        scope.resClass = "alert-danger";
                        $().blockPage(false);
                    } else if (data.stscd === "SWEB_9000") {

                        scope.captchaError = true;
                        scope.loadingEle = false;
                        scope.captchaValue = null;
                        scope.refreshCaptcha();
                        scope.resClass = "";
                        $().blockPage(false);
                    } else {
                        scope.waitMessage = "Retrieving installed digital signatures.. ";
                        scope.resClass = "alert-warning";
                        var hash = scope.callBack();
                        hash.then(function(dhash) {
                            if (!scope.connection) {
                                $().blockPage(true);
                                utilFunctions.connectEmsigner().then(function(conn) {
                                    scope.connection = conn;
                                    scope.dscAction(dhash);
                                }, function(err) {
                                    $().blockPage(false);
                                    if (err.status && err.status === "500") {
                                        scope.waitMessage = "Please install and use the correct EMSigner. The software can be downloaded from System Requirements page, link given in footer.";
                                    } else {
                                        scope.waitMessage = "Unable to connect to the installed EMSigner. Please close any other application running on following ports 1585, 2095, 2568, 2868, 4587 and restart your system, and try again.";
                                    }
                                    scope.disableEle = false;
                                    scope.resClass = "alert-danger";
                                });
                            } else {
                                $().blockPage(true);
                                scope.dscAction(dhash);
                            }

                        }, function() {
                            scope.waitMessage = "Failed to generate hash, try again";
                            scope.disableEle = false;
                            scope.resClass = "alert-danger";
                            $().blockPage(false);
                        });
                    }
                }, function(err) {
                    $().blockPage(false);
                    scope.waitMessage = "Error occured. Please try again";
                    scope.disableEle = false;
                    scope.resClass = "alert-danger";
                });
                return;

            };
            elem.on('click', function(e) {
                utilFunctions._destroyDialogue();
                if (attrs.submitGateway) {
                    scope.validateForm()
                } else {
                    $timeout(function() {
                        var conf = utilFunctions.createDialogue({
                            "type": "Warning",
                            "title": "Warning",
                            "callback": "validateForm()",
                            "ok_btn_title": "Yes",
                            "cancel_btn_title": "No"
                        });
                        $('body').append($compile(conf)(scope));
                        $("#confirmDlg").modal('show');
                        $("#confirmDlg p").html("Digital signatures are governed by the provisions of Information Technology Act, 2000 (“IT Act”) and rules made thereunder. It is a mode of authenticating electronic records [Section 2(p) of IT Act]. Affixing digital signature on any document herein is deemed to be equivalent to affixing hand written signature/mark on such information/document (Section 5 of IT Act). Fraudulently/Dishonestly making use of any other person’s digital signature is a punishable offence under IT Act (Section 66 C). Before attaching your digital signature certificate, please be certain that you wish to authenticate this electronic record.<br> Do you want to proceed to attach Digital Signature Certificate?");
                    }, 600);
                }
                e.preventDefault();
                e.stopPropagation();
                return;
                //scope.loadingEle = true;
                //scope.disableEle = false;
            });
            //        }
        }
        return {
            restrict: 'A',
            scope: {
                "signUrl": "=",
                "panAuth": "=",
                "userAuth": "=",
                "loadingEle": "=",
                "disableEle": "=",
                "waitMessage": "=",
                "resClass": "=",
                "rPayload": "=",
                "captchaError": "=",
                "callBack": "&",
                "successCallBack": "&",
                "submitCk": "&",
                "stCode": "@",
                "uuid": "@",
                "captchaValue": "=",
                "refreshCaptcha": "&"
            },
            compile: function(tElement) {
                return link;
            }
        };
    }
]);
/*
myApp.factory('resolves', ["$q", "$http", "servers", function ($q, $http, servers) {
    var promises = [];
    return {
        ready: function () {
            //return $q.all(promises);
            if (servers) {
                var def = $q.defer();
                $http.get("props").success(function (data) {
                    def.resolve(data);
                });
                return def.promise;
            }
        }
    };
}]);
// This will boostrap the application but not run the compilation until
// the resolves have all resolved.
angular.asyncBootstrap = function (element, modules) {
    element = angular.element(element);
    modules = modules || [];
    modules.unshift(['$provide', function ($provide) {
        $provide.value('$rootElement', element);
    }]);
    modules.unshift('ng');
    var $injector = angular.injector(modules);

    $injector.invoke(["$rootElement", "$rootScope", "$compile", "resolves", "servers", function ($rootElement, $rootScope, $compile, resolves, servers) {
        $rootScope.$apply(function () {
            if (servers === false || servers === undefined) {
                $rootElement.data('$injector', $injector);
                $compile($rootElement)($rootScope);
            } else {
                resolves.ready().then(function (data) {
                    if (servers) {
                        $().setServers(data);
                        $rootScope.servers = data;
                    }
                    $rootElement.data('$injector', $injector);
                    $compile($rootElement)($rootScope);
                });
            }
        });
    }]);
};
*/
myApp.directive('capitalize', function() {
    return {
        restrict: 'A',
        require: '?ngModel',
        link: function(scope, element, attrs, ngModel) {

            var capitalize = function(inputValue) {
                switch (attrs.capitalize) {
                    case "toUpperCaseFirstChar":
                        return (inputValue || '').toUpperCaseFirstChar();
                    case "toLowerCaseFirstChar":
                        return (inputValue || '').toLowerCaseFirstChar();
                    case "toUpperCaseEachWord":
                        return (inputValue || '').toUpperCaseEachWord();
                    case "toLowerCaseEachWord":
                        return (inputValue || '').toLowerCaseEachWord();
                    case "toCamelCase":
                        return (inputValue || '').toCamelCase();
                    case "toUpperCase":
                        return (inputValue || '').toUpperCase();
                    case "toLowerCase":
                        return (inputValue || '').toLowerCase();
                    default:
                        return (inputValue || '').toUpperCase();
                }
            };
            if (ngModel) {
                ngModel.$formatters.push(capitalize);
                ngModel._$setViewValue = ngModel.$setViewValue;
                ngModel.$setViewValue = function(val) {
                    ngModel._$setViewValue(capitalize(val));
                    ngModel.$render();
                };
            } else {
                element.val(capitalize(element.val()));
                element.on("keypress keyup", function() {
                    scope.$evalAsync(function() {
                        element.val(capitalize(element.val()));
                    });
                });
            }
        }
    };
});

myApp.directive('format', ['$filter', '$locale', function($filter, $locale) {
    return {
        require: '?ngModel',
        link: function(scope, elem, attrs, ctrl) {
            if (!ctrl) {
                return;
            }

            ctrl.$formatters.unshift(function(a) {
                $locale.NUMBER_FORMATS.PATTERNS[1].gSize = 2;
                if (attrs.format && attrs.format.length > 0) {
                    return $filter(attrs.format)(ctrl.$modelValue, '₹', attrs.fraction);
                }
                return ctrl.$modelValue;
            });
            ctrl.$parsers.push(function(input) {
                var myval = input;
                var patt15 = /^(\-?(\d{0,13})(\.\d{0,2})?)$/
                //var totalpatt= new RegExp("^(\-?(\d{0,15}|\d{0,11})(\.\d{0,2})?)$");
                if (attrs.id === 'invval' && !attrs.isrefund) {
                    var patt15 = /^(\-?(\d{0,13})(\.\d{0,2})?)$/
                }
                if (attrs.id === 'invval' && attrs.isrefund) {
                    var patt15 = /^(\-?(\d{0,17})(\.\d{0,2})?)$/
                }

                if (patt15.test(myval)) {
                    var patt = new RegExp("₹");
                    if (patt.test(myval)) {
                        myval = myval.replace(/\,|₹/g, '');
                    }

                    var myval = myval.toString();

                    if (myval.split('.')[0].length > 13 && attrs.id !== 'invval') {
                        ctrl.$setViewValue(ctrl.$modelValue);
                        ctrl.$render();
                        return ctrl.$modelValue;
                    } else if (myval.split('.')[0].length > 13 && attrs.id === 'invval' && !attrs.isrefund) {
                        ctrl.$setViewValue(ctrl.$modelValue);
                        ctrl.$render();
                        return ctrl.$modelValue;
                    } else if (myval.split('.')[0].length > 17 && attrs.id === 'invval' && attrs.isrefund) {
                        ctrl.$setViewValue(ctrl.$modelValue);
                        ctrl.$render();
                        return ctrl.$modelValue;
                    } else {
                        ctrl.$render();
                        return myval;
                    }
                } else {
                    ctrl.$setViewValue(ctrl.$modelValue);
                    ctrl.$render();
                    return ctrl.$modelValue;
                }
            });
            elem.bind('keypress', function(e) {
                var key = e.keyCode || e.charCode || 0;
                if (key === 46 && parseInt(attrs.fraction, 10) === 0) {
                    e.preventDefault();
                    return false;
                }
                if (key === 46 && this.value.indexOf('.') >= 0) {
                    e.preventDefault();
                    return false;
                }
                if ($.inArray(key, [8, 9, 27, 13, 46]) !== -1 ||
                    // Allow: Ctrl+A, Command+A
                    (key === 65 && (e.ctrlKey === true || e.metaKey === true))) {
                    return;
                }
                //&& (e.keyCode < 96 || e.keyCode > 105)
                if (!attrs.isneg) {
                    if (e.altKey || e.shiftKey || (((key < 48 || key > 57)))) {
                        e.preventDefault();
                        return false;
                    }
                } else {
                    if (key !== 45) {
                        if (e.altKey || e.shiftKey || (((key < 48 || key > 57)))) {
                            e.preventDefault();
                            return false;
                        }
                    }
                }
                if (attrs.format.length == 0 && this.value > 100) {
                    e.preventDefault();
                    return false;
                }
            });
            elem.bind('focus', function(e) {
                if (parseFloat(ctrl.$modelValue) == 0) {
                    if (attrs.isrefund) {
                        ctrl.$modelValue = null;
                        $(elem).val(null);
                    } else {
                        ctrl.$modelValue = '';
                        $(elem).val('');
                    }
                } else if (isNaN(parseFloat(ctrl.$modelValue))) {
                    if (attrs.isrefund) {
                        ctrl.$modelValue = null;
                        $(elem).val(null);
                    }
                }
            });
            elem.bind('paste', function(e) {
                e.preventDefault();
            });
            elem.bind('blur', function(event) {
                var plainNumber = elem.val().replace(/[^\d|\-+|\.+]/g, '');
                //elem.val($filter(attrs.format)(plainNumber, '₹', attrs.fraction));
                //$locale.NUMBER_FORMATS.PATTERNS[0].gSize = 2;
                $locale.NUMBER_FORMATS.PATTERNS[1].gSize = 2;
                scope.$apply(function() {
                    var value1 = parseFloat(plainNumber);
                    if (!isNaN(parseFloat(plainNumber).toFixed(attrs.fraction))) {
                        if (value1 >= 1000000000000000 && attrs.id === 'invval') {
                            var value = parseFloat(parseFloat(plainNumber).toFixed(attrs.fraction)) - 0.10;
                            ctrl.$setViewValue(value);
                        } else {
                            ctrl.$setViewValue(parseFloat(plainNumber).toFixed(attrs.fraction));
                        }
                    } else {
                        ctrl.$setViewValue("");
                    }

                    if (!isNaN(parseFloat(plainNumber).toFixed(attrs.fraction)) && attrs.format && attrs.format.length > 0) {
                        if (value1 >= 1000000000000000 && attrs.id === 'invval') {
                            var value = parseFloat(parseFloat(plainNumber).toFixed(attrs.fraction)) - 0.10;
                            elem.val($filter(attrs.format)(value.toString(), '₹', attrs.fraction));
                        } else {
                            elem.val($filter(attrs.format)(plainNumber, '₹', attrs.fraction));
                        }

                    } else if (attrs.isrefund) {
                        if (isNaN(parseFloat(ctrl.$modelValue))) {
                            ctrl.$setViewValue(parseInt(0));
                            elem.val($filter(attrs.format)(plainNumber, '₹', attrs.fraction));
                        } else {
                            console.log(parseFloat(ctrl.$modelValue));
                            elem.val($filter(attrs.format)(plainNumber, '₹', attrs.fraction));
                        }

                    } else {
                        elem.val($filter(attrs.format)(null, '₹', attrs.fraction));
                    }

                });
            });
        }
    };
}]);
myApp.directive('formatpos', ['$filter', '$locale', function($filter, $locale) {
    return {
        require: '?ngModel',
        link: function(scope, elem, attrs, ctrl) {
            if (!ctrl) {
                return;
            }

            ctrl.$formatters.unshift(function(a) {
                $locale.NUMBER_FORMATS.PATTERNS[1].gSize = 2;
                if (attrs.formatpos && attrs.formatpos.length > 0) {
                    if (attrs.formatpos == "number") {
                        return $filter(attrs.formatpos)(ctrl.$modelValue, '', attrs.fraction);
                    } else {
                        return $filter(attrs.formatpos)(ctrl.$modelValue, '₹', attrs.fraction);
                    }

                }
                return ctrl.$modelValue;
            });
            ctrl.$parsers.push(function(input) {
                if (attrs.isrfd) {
                    var myval = input;
                    var patt15 = /^(\-?(\d{0,13})(\.\d{0,2})?)$/
                    //var totalpatt= new RegExp("^(\-?(\d{0,15}|\d{0,11})(\.\d{0,2})?)$");
                    if (attrs.id === 'invval') {
                        var patt15 = /^(\-?(\d{0,17})(\.\d{0,2})?)$/
                    }

                    if (patt15.test(myval)) {
                        var patt = new RegExp("₹");
                        if (patt.test(myval)) {
                            myval = myval.replace(/\,|₹/g, '');
                        }

                        var myval = myval.toString();

                        if (myval.split('.')[0].length > 13 && attrs.id !== 'invval') {
                            ctrl.$setViewValue(ctrl.$modelValue);
                            ctrl.$render();
                            return ctrl.$modelValue;
                        } else if (myval.split('.')[0].length > 17 && attrs.id === 'invval') {
                            ctrl.$setViewValue(ctrl.$modelValue);
                            ctrl.$render();
                            return ctrl.$modelValue;
                        } else {

                            ctrl.$render();
                            return myval;
                        }
                    } else {
                        ctrl.$setViewValue(ctrl.$modelValue);
                        ctrl.$render();
                        return ctrl.$modelValue;
                    }
                }
            });
            elem.bind('keypress', function(e) {
                var key = e.keyCode || e.charCode || 0;
                if (key === 46 && parseInt(attrs.fraction, 10) === 0) {
                    e.preventDefault();
                    return false;
                }
                if (key === 46 && this.value.indexOf('.') >= 0) {
                    e.preventDefault();
                    return false;
                }
                if ($.inArray(key, [8, 9, 27, 13, 46]) !== -1 ||
                    // Allow: Ctrl+A, Command+A
                    (key === 65 && (e.ctrlKey === true || e.metaKey === true))) {
                    return;
                }
                //&& (e.keyCode < 96 || e.keyCode > 105)
                if (!attrs.isneg) {
                    if (e.altKey || e.shiftKey || (((key < 48 || key > 57)))) {
                        e.preventDefault();
                        return false;
                    }
                } else {
                    if (key !== 45) {
                        if (e.altKey || e.shiftKey || (((key < 48 || key > 57)))) {
                            e.preventDefault();
                            return false;
                        }
                    }
                }
                if (attrs.formatpos.length == 0 && this.value > 100) {
                    e.preventDefault();
                    return false;
                }
            });
            elem.bind('focus', function(e) {
                if (parseFloat(ctrl.$modelValue) == 0) {
                    if (attrs.isrfd) {
                        ctrl.$modelValue = null;
                        $(elem).val(null);
                    } else {
                        ctrl.$modelValue = '';
                        $(elem).val('');
                    }
                } else if (isNaN(parseFloat(ctrl.$modelValue))) {
                    if (attrs.isrfd) {
                        ctrl.$modelValue = null;
                        $(elem).val(null);
                    }
                }
            });
            elem.bind('paste', function(e) {
                e.preventDefault();
            });
            elem.bind('blur', function(event) {
                var plainNumber = elem.val().replace(/[^\d|\-+|\.+]/g, '');
                //elem.val($filter(attrs.formatrfd)(plainNumber, '₹', attrs.fraction));
                //$locale.NUMBER_FORMATS.PATTERNS[0].gSize = 2;
                $locale.NUMBER_FORMATS.PATTERNS[1].gSize = 2;
                scope.$apply(function() {
                    var value1 = parseFloat(plainNumber);
                    if (!isNaN(parseFloat(plainNumber).toFixed(attrs.fraction))) {
                        if (value1 >= 1000000000000000 && attrs.id === 'invval') {
                            var value = parseFloat(parseFloat(plainNumber).toFixed(attrs.fraction)) - 0.10;
                            ctrl.$setViewValue(value);
                        } else {
                            ctrl.$setViewValue(parseFloat(plainNumber).toFixed(attrs.fraction));
                        }
                    } else {
                        ctrl.$setViewValue("");
                    }

                    if (!isNaN(parseFloat(plainNumber).toFixed(attrs.fraction)) && attrs.formatpos && attrs.formatpos.length > 0) {
                        if (value1 >= 1000000000000000 && attrs.id === 'invval') {
                            var value = parseFloat(parseFloat(plainNumber).toFixed(attrs.fraction)) - 0.10;
                            if (attrs.formatpos == "number") {
                                elem.val($filter(attrs.formatpos)(value.toString(), '', attrs.fraction));
                            } else {
                                elem.val($filter(attrs.formatpos)(value.toString(), '₹', attrs.fraction));
                            }
                        } else {
                            if (attrs.formatpos == "number") {
                                elem.val($filter(attrs.formatpos)(plainNumber, '', attrs.fraction));
                            } else {
                                elem.val($filter(attrs.formatpos)(plainNumber, '₹', attrs.fraction));
                            }
                        }

                    } else if (attrs.isrfd) {
                        if (isNaN(parseFloat(ctrl.$modelValue))) {
                            ctrl.$setViewValue(parseInt(0));
                            if (attrs.formatpos == "number") {
                                elem.val($filter(attrs.formatpos)(plainNumber, '', attrs.fraction));
                            } else {
                                elem.val($filter(attrs.formatpos)(plainNumber, '₹', attrs.fraction));
                            }
                        } else {
                            if (attrs.formatpos == "number") {
                                elem.val($filter(attrs.formatpos)(plainNumber, '', attrs.fraction));
                            } else {
                                elem.val($filter(attrs.formatpos)(plainNumber, '₹', attrs.fraction));
                            }
                        }
                    } else {
                        if (attrs.formatpos == "number") {
                            elem.val($filter(attrs.formatpos)(null, '', attrs.fraction));
                        } else {
                            elem.val($filter(attrs.formatpos)(null, '₹', attrs.fraction));
                        }

                    }

                });
            });
        }
    };
}]);

//CR#19321
myApp.directive('formatAato', ['$filter', '$locale', function($filter, $locale) {
    return {
        require: '?ngModel',
        link: function(scope, elem, attrs, ctrl) {
            if (!ctrl) {
                return;
            }

            ctrl.$formatters.unshift(function(a) {
                $locale.NUMBER_FORMATS.PATTERNS[1].gSize = 2;
                if (attrs.formatAato && attrs.formatAato.length > 0) {
                    return $filter(attrs.formatAato)(ctrl.$modelValue, '', attrs.fraction); // removed ₹ symbol as param for CR 19321
                }
                return ctrl.$modelValue;
            });
            ctrl.$parsers.push(function(input) {
                var myval = input;
                var patt15 = /^(\-?(\d{0,15})(\.\d{0,2})?)$/
                //var totalpatt= new RegExp("^(\-?(\d{0,15}|\d{0,11})(\.\d{0,2})?)$");
                if (attrs.id === 'invval' && !attrs.isrefund) {
                    var patt15 = /^(\-?(\d{0,13})(\.\d{0,2})?)$/
                }
                if (attrs.id === 'invval' && attrs.isrefund) {
                    var patt15 = /^(\-?(\d{0,17})(\.\d{0,2})?)$/
                }

                if (patt15.test(myval)) {
                    var patt = new RegExp("₹");
                    if (patt.test(myval)) {
                        myval = myval.replace(/\,|₹/g, '');
                    }

                    var myval = myval.toString();

                    if (myval.split('.')[0].length > 17 && attrs.id !== 'invval') {
                        ctrl.$setViewValue(ctrl.$modelValue);
                        ctrl.$render();
                        return ctrl.$modelValue;
                    } else {
                        ctrl.$render();
                        return myval;
                    }
                } else {
                    ctrl.$setViewValue(ctrl.$modelValue);
                    ctrl.$render();
                    return ctrl.$modelValue;
                }
            });
            elem.bind('keypress', function(e) {
                var key = e.keyCode || e.charCode || 0;
                if (key === 46 && parseInt(attrs.fraction, 10) === 0) {
                    e.preventDefault();
                    return false;
                }
                if (key === 46 && this.value.indexOf('.') >= 0) {
                    e.preventDefault();
                    return false;
                }
                if ($.inArray(key, [8, 9, 27, 13, 46]) !== -1 ||
                    // Allow: Ctrl+A, Command+A
                    (key === 65 && (e.ctrlKey === true || e.metaKey === true))) {
                    return;
                }
                //&& (e.keyCode < 96 || e.keyCode > 105)
                if (!attrs.isneg) {
                    if (e.altKey || e.shiftKey || (((key < 48 || key > 57)))) {
                        e.preventDefault();
                        return false;
                    }
                } else {
                    if (key !== 45) {
                        if (e.altKey || e.shiftKey || (((key < 48 || key > 57)))) {
                            e.preventDefault();
                            return false;
                        }
                    }
                }
                if (attrs.formatAato.length == 0 && this.value > 100) {
                    e.preventDefault();
                    return false;
                }
            });
            elem.bind('focus', function(e) {
                if (parseFloat(ctrl.$modelValue) == 0) {
                    if (attrs.isrefund) {
                        ctrl.$modelValue = null;
                        $(elem).val(null);
                    } else {
                        ctrl.$modelValue = '';
                        $(elem).val('');
                    }
                } else if (isNaN(parseFloat(ctrl.$modelValue))) {
                    if (attrs.isrefund) {
                        ctrl.$modelValue = null;
                        $(elem).val(null);
                    }
                }
            });
            elem.bind('paste', function(e) {
                e.preventDefault();
            });
            elem.bind('blur', function(event) {
                var plainNumber = elem.val().replace(/[^\d|\-+|\.+]/g, '');
                //elem.val($filter(attrs.format)(plainNumber, '₹', attrs.fraction));
                //$locale.NUMBER_FORMATS.PATTERNS[0].gSize = 2;
                $locale.NUMBER_FORMATS.PATTERNS[1].gSize = 2;
                scope.$apply(function() {
                    var value1 = parseFloat(plainNumber);
                    if (!isNaN(parseFloat(plainNumber).toFixed(attrs.fraction))) {
                        if (value1 >= 1000000000000000 && attrs.id === 'invval') {
                            var value = parseFloat(parseFloat(plainNumber).toFixed(attrs.fraction)) - 0.10;
                            ctrl.$setViewValue(value);
                        } else {
                            ctrl.$setViewValue(parseFloat(plainNumber).toFixed(attrs.fraction));
                        }
                    } else {
                        ctrl.$setViewValue("");
                    }

                    if (!isNaN(parseFloat(plainNumber).toFixed(attrs.fraction)) && attrs.formatAato && attrs.formatAato.length > 0) {
                        if (value1 >= 1000000000000000 && attrs.id === 'invval') {
                            var value = parseFloat(parseFloat(plainNumber).toFixed(attrs.fraction)) - 0.10;
                            elem.val($filter(attrs.formatAato)(value.toString(), '', attrs.fraction));
                        } else {
                            elem.val($filter(attrs.formatAato)(plainNumber, '', attrs.fraction));
                        }

                    } else {
                        elem.val($filter(attrs.formatAato)(null, '', attrs.fraction));
                    }

                });
            });
        }
    };
}]);
myApp.filter('words', function() {
    function isInteger(x) {
        return parseInt(x);
    }

    function fract(n) {
        //commented as this is a reserved function, resultled in minification failure...also not used
        //return int(String(n).split('.')[1] || 0);
    }
    return function(value) {
        function toWords(a) {
            if (0 > a || $().getConstant("PAYMENT_MAX_NUM") < a) {
                return "Number is out of range";
            }
            var b = "",
                c, d, e, f, g;
            c = Math.floor(a / 1E7);
            a -= 1E7 * c;
            d = Math.floor(a / 1E5);
            a -= 1E5 * d;
            f = Math.floor(a / 1E3);
            a -= 1E3 * f;
            g = Math.floor(a / 100);
            a %= 100;
            e = Math.floor(a / 10);
            a = Math.floor(a % 10);
            0 < c && (b += toWords(c) + " Crore ");
            0 < d && (b += ("" === b ? "" : " ") + toWords(d) + " Lakhs ");
            0 < f && (b += ("" === b ? "" : " ") + toWords(f) + " Thousand ");
            g && (b += ("" === b ? "" : " ") + toWords(g) + " hundred ");
            c = " One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve Thirteen Fourteen Fifteen Sixteen Seventeen Eightteen Nineteen".split(" ");
            d = "  Twenty Thirty Fourty Fifty Sixty Seventy Eighty Ninety".split(" ");
            if (0 < e || 0 < a) {
                2 > e ? b += c[10 * e + a] : (b += d[e], 0 < a && (b += "-" + c[a]));
            }
            "" == b && (b = "null");
            return b;
        }
        //if(value%1)

        if (value && isInteger(value) && !isNaN(value)) {
            return "Rupees " + toWords(value) + " Only";
        }


    };

});
myApp.directive('checkList', function() {
    return {
        scope: {
            checkList: '=',
            value: '@',
            chkAll: '='
        },
        link: function(scope, elem, attrs) {

            var handler = function(setup) {
                var checked = elem.prop('checked');

                var index = -1;
                if (!scope.checkList) {
                    scope.checkList = [];
                }
                index = scope.checkList.indexOf(scope.value);

                if (checked && index == -1) {
                    if (setup)
                        elem.prop('checked', false);
                    else scope.checkList.push(scope.value);
                } else if (!checked && index != -1) {
                    if (setup) elem.prop('checked', true);
                    else scope.checkList.splice(index, 1);
                }
            };

            var setupHandler = handler.bind(null, true);
            var changeHandler = handler.bind(null, false);

            elem.on('change', function() {
                scope.$apply(changeHandler);
                if (scope.checkList.length != 5 && scope.chkAll) {
                    scope.$apply(function() {
                        scope.chkAll = false;

                    });
                }
            });
            scope.$watch('checkList', setupHandler, true);
        }
    };
});
myApp.filter("ordinal", function() {
    return function(array, key, value) {
        if (!array) return [];
        return array.filter(function(i) {
            /*if(i[key] === value) {
            	return i;
            }*/
            key.split(".").map(function(item) {
                if (i.hasOwnProperty(item)) {
                    i = i[item];
                }
            });
            if (i === value) {
                return i;
            }
        });
        return [];
    };
});
myApp.filter('numkeys', function() {
    return function(object) {
        if (!object) {
            return [];
        }
        return Object.keys(object);
    }
});
myApp.directive("captcha", function() {
    function link(scope, element, attrs) {
        angular.extend(scope.captchaObject, {
            refresh: function() {
                scope.refreshCaptcha();
            }
        });
        scope.setResetErr = function(vari, msg) {
            setTimeout(function() {
                scope.$apply(function() {
                    scope[vari] = msg;
                });
            }, 100);
        }
        scope.loadCaptcha = function() {
            var x = $(element).find('audio');
            var $img = $(element).find('img').first();
            $img.addClass("captcha-loading").removeClass("captcha");
            //scope.captcha_url = attrs.imgCaptchaUrl + "?rnd=" + Math.random();
            scope.captcha_url = "/services/captcha?rnd=" + Math.random();
            scope.setResetErr("captchaErr", "Loading CAPTCHA...");

            $img.off("load error");
            $img.on("load", function() {
                $img.removeClass('captcha-loading').addClass("captcha");
                scope.setResetErr('captchaErr', undefined);
            });
            $img.on("error", function() {
                $img.removeClass('captcha-loading').addClass("captcha");
                scope.setResetErr("captchaErr", "Unable to load CAPTCHA image. Please click refresh button to load.");
            });
        };
        scope.loadCaptcha();
        scope.play = function() {
            if (!scope.playAudio) {
                scope.playAudio = true;
                setTimeout(function() {
                    var x = $(element).find('audio');
                    x[0].src = "/services/audiocaptcha";
                }, 50);
            } else {
                var x = $(element).find('audio');
                x[0].play();
            }
            scope.setResetErr('playingCap', true);
            scope.setResetErr('captchaErr', "Loading/Playing audio");
            scope.played();
        }
        scope.played = function() {
            setTimeout(function() {
                $(element).find('audio').on("ended", function() {
                    scope.setResetErr('captchaErr', undefined);
                    scope.setResetErr('playingCap', false);
                });
                $(element).find('audio').on("error", function(evt) {
                    scope.setResetErr('captchaErr', "Unable to load audio, Please try again");
                    scope.setResetErr('playingCap', false);
                });
            }, 100);
        }
        scope.refreshCaptcha = function() {
            scope.playAudio = false;
            scope.setResetErr('playingCap', false);
            scope.loadCaptcha();
        }

    }
    return {
        restrict: 'A',
        scope: {
            captchaObject: "="
        },
        template: function(ele, attrs, scope) {
            return '<audio id="audioCap" ng-if="playAudio" autoplay></audio>' +
                '<table><tr><th rowspan="2"><img id="imgCaptcha" ng-src="{{captcha_url}}" /></th>' +
                '<th><button type="button" ng-click="play()" ng-disabled="playingCap"><i class="fa fa-volume-up"></i></button></th></tr>' +
                '<tr><td><button type="button" ng-click="refreshCaptcha()" ng-disabled="playingCap"><i class="fa fa-refresh"></i></button></td></tr></table>' +
                '<p class="err" ng-show="captchaErr" data-ng-bind="captchaErr"></p>';
        },
        compile: function() {
            return link;
        }
    }
});
myApp.directive("captcha1", function() {
    function link(scope, element, attrs) {
        angular.extend(scope.captchaObject1, {
            refresh: function() {
                scope.refreshCaptcha1();
            }
        });
        scope.setResetErr = function(vari, msg) {
            setTimeout(function() {
                scope.$apply(function() {
                    scope[vari] = msg;
                });
            }, 100);
        }
        scope.loadCaptcha1 = function() {
            var x = $(element).find('audio');
            $("#imgCaptcha").addClass("captcha-loading").removeClass("captcha1");

            //scope.captcha_url = attrs.imgCaptchaUrl + "?rnd=" + Math.random();
            scope.captcha_url = "/services/captcha?rnd=" + Math.random();
            //scope.setResetErr("captchaErr", "Loading CAPTCHA...");

            $("#imgCaptcha").on("load", function() {
                $(this).removeClass('captcha-loading').addClass("captcha1");
                scope.setResetErr('captchaErr', undefined);
            });
            $("#imgCaptcha").on("error", function() {
                $(this).removeClass('captcha-loading').addClass("captcha1");
                scope.setResetErr("captchaErr", "Unable to load CAPTCHA image. Please click refresh button to load.");
            });
        };
        scope.loadCaptcha1();
        scope.play = function() {
            if (!scope.playAudio) {
                scope.playAudio = true;
                setTimeout(function() {
                    var x = $(element).find('audio');
                    x[0].src = "/services/audiocaptcha";
                }, 50);
            } else {
                var x = $(element).find('audio');
                x[0].play();
            }
            scope.setResetErr('playingCap', true);
            scope.setResetErr('captchaErr', "Loading/Playing audio");
            scope.played();
        }
        scope.played = function() {
            setTimeout(function() {
                $(element).find('audio').on("ended", function() {
                    scope.setResetErr('captchaErr', undefined);
                    scope.setResetErr('playingCap', false);
                });
                $(element).find('audio').on("error", function(evt) {
                    scope.setResetErr('captchaErr', "Unable to load audio, Please try again");
                    scope.setResetErr('playingCap', false);
                });
            }, 100);
        }
        scope.refreshCaptcha1 = function() {
            scope.playAudio = false;
            scope.setResetErr('playingCap', false);
            scope.loadCaptcha1();
        }

    }
    return {
        restrict: 'A',
        scope: {
            captchaObject1: "="
        },
        template: function(ele, attrs, scope) {
            return '<audio id="audioCap" ng-if="playAudio" autoplay></audio>' +
                '<table><tr><th rowspan="2"><img id="imgCaptcha" ng-src="{{captcha_url}}" /></th>' +
                '<th><button type="button" ng-click="play()" ng-disabled="playingCap"><i class="fa fa-volume-up"></i></button></th></tr>' +
                '<tr><td><button type="button" ng-click="refreshCaptcha1()" ng-disabled="playingCap"><i class="fa fa-refresh"></i></button></td></tr></table>' +
                '<p class="err" ng-show="captchaErr" data-ng-bind="captchaErr"></p>';
        },
        compile: function() {
            return link;
        }
    }
});
myApp.directive("captcha2", ["$location", function($location) {
    function link(scope, element, attrs) {
        console.log("dire cap2");
        console.log(scope.captcha2Object)
        //scope.captchaObjectSec = {}
        angular.extend(scope.captcha2Object, {
            refresh: function() {
                scope.refreshCaptcha2();
            }
        });
        scope.setResetErr = function(vari, msg) {
            setTimeout(function() {
                scope.$apply(function() {
                    scope[vari] = msg;
                });
            }, 100);
        }
        scope.loadCaptcha2 = function() {
            console.log('loadCaptcha2')
            var x = $(element).find('audio');
            $("#imgCaptcha2").addClass("captcha2-loading").removeClass("captcha2");
            console.log(scope.captcha_url)
            scope.captcha_url2 = "/services/captcha?rnd=" + Math.random();
            //console.log(scope.captcha_url2)
            scope.setResetErr("captchaErr", "Loading CAPTCHA12...");

            $("#imgCaptcha2").on("load", function() {
                $(this).removeClass('captcha2-loading').addClass("captcha2");
                console.log('onload')
                scope.setResetErr('captchaErr', undefined);
            });


            $("#imgCaptcha2").on("error", function() {
                $(this).removeClass('captcha2-loading').addClass("captcha2");
                scope.setResetErr("captchaErr", "Unable to load CAPTCHA image. Please click refresh button to load.");
            });
        };
        scope.loadCaptcha2();
        scope.play = function() {
            if (!scope.playAudio) {
                scope.playAudio = true;
                setTimeout(function() {
                    var x = $(element).find('audio');
                    x[0].src = "/services/audiocaptcha";
                }, 50);
            } else {
                var x = $(element).find('audio');
                x[0].play();
            }
            scope.setResetErr('playingCap', true);
            scope.setResetErr('captchaErr', "Loading/Playing audio");
            scope.played();
        }
        scope.played = function() {
            setTimeout(function() {
                $(element).find('audio').on("ended", function() {
                    scope.setResetErr('captchaErr', undefined);
                    scope.setResetErr('playingCap', false);
                });
                $(element).find('audio').on("error", function(evt) {
                    scope.setResetErr('captchaErr', "Unable to load audio, Please try again");
                    scope.setResetErr('playingCap', false);
                });
            }, 100);
        }
        scope.refreshCaptcha2 = function() {
            scope.playAudio = false;
            console.log('in refresh capt')
            scope.setResetErr('playingCap', false);
            scope.loadCaptcha2();
        }

    }
    return {
        restrict: 'A',
        scope: {
            captcha2Object: "="
        },
        template: function(ele, attrs, scope) {
            return '<audio id="audioCap" ng-if="playAudio" autoplay></audio>' +
                '<table><tr><th rowspan="2"><img id="imgCaptcha2" name="test" ng-src="{{captcha_url2}}" /></th>' +
                '<th><button type="button" ng-click="play()" ng-disabled="playingCap"><i class="fa fa-volume-up"></i></button></th></tr>' +
                '<tr><td><button type="button" ng-click="refreshCaptcha2()" ng-disabled="playingCap"><i class="fa fa-refresh"></i></button></td></tr></table>' +
                '<p class="err" ng-show="captchaErr" data-ng-bind="captchaErr"></p>';
        },
        compile: function() {
            return link;
        }
    }
}]);
myApp.directive("captcha3", ["$location", function($location) {
    function link(scope, element, attrs) {
        console.log("dire cap3");
        console.log(scope.captcha3Object)
        //scope.captchaObjectSec = {}
        angular.extend(scope.captcha3Object, {
            refresh: function() {
                scope.refreshCaptcha3();
            }
        });
        scope.setResetErr = function(vari, msg) {
            setTimeout(function() {
                scope.$apply(function() {
                    scope[vari] = msg;
                });
            }, 100);
        }
        scope.loadCaptcha3 = function() {
            console.log('loadCaptcha3')
            var x = $(element).find('audio');
            $("#imgCaptcha3").addClass("captcha3-loading").removeClass("captcha3");
            console.log(scope.captcha_url3)

            //scope.captcha_url = attrs.imgCaptchaUrl + "?rnd=" + Math.random();
            scope.captcha_url3 = "/services/captcha?rnd=" + Math.random();
            //console.log(scope.captcha_url2)
            scope.setResetErr("captchaErr", "Loading CAPTCHA123...");

            $("#imgCaptcha3").on("load", function() {
                // if($location.search()){
                // 	scope.setResetErr("captchaErr", 'laded');//$(this).removeClass('captcha-loading').addClass("captcha");
                // }
                $(this).removeClass('captcha3-loading').addClass("captcha3");
                console.log('onload')
                scope.setResetErr('captchaErr', undefined);
            });


            $("#imgCaptcha3").on("error", function() {
                $(this).removeClass('captcha3-loading').addClass("captcha3");
                scope.setResetErr("captchaErr", "Unable to load CAPTCHA image. Please click refresh button to load.");
            });
        };
        scope.loadCaptcha3();
        scope.play = function() {
            if (!scope.playAudio) {
                scope.playAudio = true;
                setTimeout(function() {
                    var x = $(element).find('audio');
                    x[0].src = "/services/audiocaptcha";
                }, 50);
            } else {
                var x = $(element).find('audio');
                x[0].play();
            }
            scope.setResetErr('playingCap', true);
            scope.setResetErr('captchaErr', "Loading/Playing audio");
            scope.played();
        }
        scope.played = function() {
            setTimeout(function() {
                $(element).find('audio').on("ended", function() {
                    scope.setResetErr('captchaErr', undefined);
                    scope.setResetErr('playingCap', false);
                });
                $(element).find('audio').on("error", function(evt) {
                    scope.setResetErr('captchaErr', "Unable to load audio, Please try again");
                    scope.setResetErr('playingCap', false);
                });
            }, 100);
        }
        scope.refreshCaptcha3 = function() {
            scope.playAudio = false;
            console.log('in refresh capt')
            scope.setResetErr('playingCap', false);
            scope.loadCaptcha3();
        }

    }
    return {
        restrict: 'A',
        scope: {
            captcha3Object: "="
        },
        template: function(ele, attrs, scope) {
            return '<audio id="audioCap" ng-if="playAudio" autoplay></audio>' +
                '<table><tr><th rowspan="2"><img id="imgCaptcha3" name="test" ng-src="{{captcha_url3}}" /></th>' +
                '<th><button type="button" ng-click="play()" ng-disabled="playingCap"><i class="fa fa-volume-up"></i></button></th></tr>' +
                '<tr><td><button type="button" ng-click="refreshCaptcha3()" ng-disabled="playingCap"><i class="fa fa-refresh"></i></button></td></tr></table>' +
                '<p class="err" ng-show="captchaErr" data-ng-bind="captchaErr"></p>';
        },
        compile: function() {
            return link;
        }
    }
}]);
// OTP Verification for GSTIN - Resend Captcha
myApp.directive("captcha4", function() {
    function link(scope, element, attrs) {
        angular.extend(scope.captchaObject4, {
            refresh: function() {
                scope.refreshCaptcha4();
            }
        });
        scope.setResetErr = function(vari, msg) {
            setTimeout(function() {
                scope.$apply(function() {
                    scope[vari] = msg;
                });
            }, 100);
        }
        scope.loadCaptcha4 = function() {
            var x = $(element).find('audio');
            var $img = $(element).find('img').first();
            $img.addClass("captcha-loading").removeClass("captcha4");
            scope.captcha_url = "/services/captcha?rnd=" + Math.random();
            //scope.setResetErr("captchaErr", "Loading CAPTCHA...");

            $img.off("load error");
            $img.on("load", function() {
                $img.removeClass('captcha-loading').addClass("captcha4");
                scope.setResetErr('captchaErr', undefined);
            });
            $img.on("error", function() {
                $img.removeClass('captcha-loading').addClass("captcha4");
                scope.setResetErr("captchaErr", "Unable to load CAPTCHA image. Please click refresh button to load.");
            });
        };
        scope.loadCaptcha4();
        scope.play = function() {
            if (!scope.playAudio) {
                scope.playAudio = true;
                setTimeout(function() {
                    var x = $(element).find('audio');
                    x[0].src = "/services/audiocaptcha";
                }, 50);
            } else {
                var x = $(element).find('audio');
                x[0].play();
            }
            scope.setResetErr('playingCap', true);
            scope.setResetErr('captchaErr', "Loading/Playing audio");
            scope.played();
        }
        scope.played = function() {
            setTimeout(function() {
                $(element).find('audio').on("ended", function() {
                    scope.setResetErr('captchaErr', undefined);
                    scope.setResetErr('playingCap', false);
                });
                $(element).find('audio').on("error", function(evt) {
                    scope.setResetErr('captchaErr', "Unable to load audio, Please try again");
                    scope.setResetErr('playingCap', false);
                });
            }, 100);
        }
        scope.refreshCaptcha4 = function() {
            scope.playAudio = false;
            scope.setResetErr('playingCap', false);
            scope.loadCaptcha4();
        }
    }
    return {
        restrict: 'A',
        scope: {
            captchaObject4: "="
        },
        template: function(ele, attrs, scope) {
            return '<audio id="audioCap" ng-if="playAudio" autoplay></audio>' +
                '<table><tr><th rowspan="2"><img class="imgCaptcha" ng-src="{{captcha_url}}" /></th>' +
                '<th><button type="button" ng-click="play()" ng-disabled="playingCap"><i class="fa fa-volume-up"></i></button></th></tr>' +
                '<tr><td><button type="button" ng-click="refreshCaptcha4()" ng-disabled="playingCap"><i class="fa fa-refresh"></i></button></td></tr></table>' +
                '<p class="err" ng-show="captchaErr" data-ng-bind="captchaErr"></p>';
        },
        compile: function() {
            return link;
        }
    }
});
myApp.factory('FormSubmitter', ["$rootScope", "$sce", "$compile", function($rootScope, $sce, $compile) {
    return {
        submit: function(url, method, params) {
            $('body').append($compile("<data-form-submitter-directive></data-form-submitter-directive>")($rootScope));
            url = $sce.trustAsResourceUrl(url);
            $rootScope.$emit('form_submit', {
                url: url,
                method: method,
                params: params
            });
        }
    }
}])
myApp.directive('formSubmitterDirective', ["$timeout", "$rootScope", function($timeout, $rootScope) {
    return {
        restrict: 'E',
        replace: true,
        template: '<form id="formm" action="{{ formData.url }}" method="{{ formData.method }}">' +
            '   <div ng-repeat="(key,val) in formData.params">' +
            '       <input type="hidden" name="{{ key }}" value="{{ val }}" />' +
            '   </div>' +
            '</form>',
        link: function($scope, $element, $attrs) {
            $rootScope.$on('form_submit', function(event, data) {
                $scope.formData = data;
                $timeout(function() {
                    $element.submit();
                })
            })
        }
    }
}]);


//filter for CR 17641
myApp.filter('RSNLIST', function() {
    return function(input) {
        switch (input) {
            case 'EXPWOP':
                return "Exports of Goods/Services - without Payment of Tax (accumulated ITC) (Excluding Electricity)";
                break;
            case 'EXPEWOP':
                return "Export of Electricity without Payment of Tax (accumulated ITC)";
                break;
            case 'EXPWP':
                return "Export of Services - with Payment of Tax";
                break;
            case 'EXBCL':
                return "Excess balance in the Electronic Cash Ledger";
                break;
            case 'SEZWOP':
                return "Supplies made to SEZ Unit/SEZ Developer without Payment of Tax";
                break;
            case 'INVITC':
                return "ITC accumulated due to Inverted Tax Structure [clause (ii) of first proviso to section 54(3)]";
                break;
            case 'EXPRDE':
                return "On account of Refund by Recipient of deemed export";
                break;
            case 'SEZWP':
                return "Supplies made to SEZ Unit/SEZ Developer with Payment of Tax";
                break;
            case 'ASSORD':
                return "On account of Assessment/Enforcement/Appeal/Revision/Any Other Order";
                break;
            case 'EMBIO':
                return "Embassy/International Organization";
                break;
            case "INTRVC":
                return "Tax paid on an Intra-State supply which is subsequently held to be Inter-State supply and vice versa (change of POS)"
                break;
            case "EXPSDE":
                return "On account of Refund by Supplier of deemed export"
                break;
            case "ANYOTH":
                return "Any other (specify)"
                break;
            case "ANYOTH_AUTO":
                return "Any other (GST paid on export of goods)"
                break;
            case "XSPAY":
                return "Excess payment of tax"
                break;
            case "SEZDTA":
                return "Refund by SEZ on account of supplies received from DTA – With payment of Tax";
                break;
            case "SUPNP":
                return "Tax paid on advance receipt against which supply has not been made, either wholly or partially and for which invoice has not been issued";
                break;
            case "RFURD":
                return "Refund for Unregistered Taxpayer"
                break;
            case "RFCSD":
                return "Inward Supplies of Goods by Canteen Store Department (CSD)"
                break;

        }
    }
});



myApp.filter('MONTH', function() {
    return function(input) {
        switch (input) {
            case '01':
                return "JANUARY";
                break;
            case '02':
                return "FEBRUARY";
                break;
            case '03':
                return "MARCH";
                break;
            case '04':
                return "APRIL";
                break;
            case '05':
                return "MAY";
                break;
            case '06':
                return "JUNE";
                break;
            case '07':
                return "JULY";
                break;
            case '08':
                return "AUGUST";
                break;
            case '09':
                return "SEPTEMBER";
                break;
            case '10':
                return "OCTOBER";
                break;
            case '11':
                return "NOVEMBER";
                break;
            case '12':
                return "DECEMBER";
                break;
            case '13':
                return "Apr-Jun";
                break;
            case '14':
                return "Jul-Sep";
                break;
            case '15':
                return "Oct-Dec";
                break;
            case '16':
                return "Jan-Mar";
                break;
            default:
                return "NA";

        }
    }
});

//filter for CR-18536

myApp.filter('LATEFEEMONTH', function() {
    return function(input) {
        if (!input) {
            return;
        }
        var monthname = "";
        var year = input.slice(4);
        var month = input.slice(0, 2);
        var monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
            'July', 'August', 'September', 'October', 'November', 'December'
        ];
        monthname = monthNames[month - 1];
        monthname = monthname + ' ' + year;
        return monthname;
    };
});

myApp.filter('MONTHFORMAT', function() {
    return function(input) {
        switch (input) {
            case '01':
                return "JAN";
                break;
            case '02':
                return "FEB";
                break;
            case '03':
                return "MAR";
                break;
            case '04':
                return "APR";
                break;
            case '05':
                return "MAY";
                break;
            case '06':
                return "JUN";
                break;
            case '07':
                return "JUL";
                break;
            case '08':
                return "AUG";
                break;
            case '09':
                return "SEP";
                break;
            case '10':
                return "OCT";
                break;
            case '11':
                return "NOV";
                break;
            case '12':
                return "DEC";
                break;
            case '13':
                return "Apr-Jun";
                break;
            case '14':
                return "Jul-Sep";
                break;
            case '15':
                return "Oct-Dec";
                break;
            case '16':
                return "Jan-Mar";
                break;
            default:
                return "NA";

        }
    }
});








//returns directives and filters
myApp.filter('INRPAY', function() {
    return function(input) {
        if (!isNaN(input)) {

            if (input === '0' || input === null) {
                return 0;
            }
            var result = input.toString().split('.');

            var lastThree = result[0].substring(result[0].length - 3);
            var otherNumbers = result[0].substring(0, result[0].length - 3);
            if (otherNumbers != '')
                lastThree = ',' + lastThree;
            var output = otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + lastThree;
            if (result.length > 1) {
                if (result[1].length == 1) {
                    output += "." + result[1].substring(0, 1) + '0';
                } else {
                    output += "." + result[1].substring(0, 2);
                }
            }


            return output;
        }
    }
});


myApp.filter('INRDecimal', function() {
    return function(input) {
        if (!isNaN(input)) {

            if (input === '0' || input === null) {
                return 0;
            }

            //var output = Number(input).toLocaleString('en-IN');   <-- This method is not working fine in all browsers!           
            var result = input.toString().split('.');

            var lastThree = result[0].substring(result[0].length - 3);
            var otherNumbers = result[0].substring(0, result[0].length - 3);
            if (otherNumbers != '')
                lastThree = ',' + lastThree;
            var output = otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + lastThree;

            if (output.length >= 15) {
                var showval = output.substring(0, 15) + '...';
                return showval
            }

            if (result.length > 1) {

                if (result[1].length == 1) {
                    output += "." + result[1].substring(0, 1) + '0';
                } else {
                    output += "." + result[1].substring(0, 2);
                }
            } else {
                output += ".00";
            }

            return output;
        }
    }
});
myApp.filter('INR', function() {
    return function(input, arg) {
        if (!isNaN(input)) {

            if (input === '0' || input === null) {
                return 0;
            }
            //var output = Number(input).toLocaleString('en-IN');   <-- This method is not working fine in all browsers!   
            var isNegative = parseFloat(input) < 0;
            input = Math.abs(parseFloat(input));
            var result = input.toString().split('.');
            var lastThree = result[0].substring(result[0].length - 3);
            var otherNumbers = result[0].substring(0, result[0].length - 3);
            if (otherNumbers != '')
                lastThree = ',' + lastThree;
            var output = otherNumbers.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + lastThree;
            if (arg === 'ret') {
                if (output.length >= 15) {
                    var showval = output.substring(0, 15) + '...';
                    return showval
                }
            }
            if (result.length > 1) {
                if (result[1].length == 1) {
                    output += "." + result[1].substring(0, 1) + '0';
                } else {
                    output += "." + result[1].substring(0, 2);
                }
            } else {
                if (arg === 'pay') {
                    output = output;
                } else {
                    output += ".00";
                }
            }

            return output;
        }
    }
});

//CR23369 date in format-> Mon-YY
myApp.filter('csvdate', function() {
    return function(input) {
        if (input === undefined)
            return null;
        var monNo = Number(input.substring(0, 2));
        var year = input.substring(4, 6);
        var prd = "";
        var monthArray = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        var mon = monthArray[monNo - 1];
        return prd = mon + "-" + year;
    }
});

myApp.directive('percentage', function() {
    var link = function(scope, element, attrs, ngModel) {
        var parsePercentage = function(input) {
            var oldValue = ngModel.$modelValue;
            var inputFloat = parseFloat(input);
            if (isNaN(inputFloat)) {
                input = input.replace(/^([^0-9]*)$/, '');
                ngModel.$setViewValue(input);
                ngModel.$render();
                return input;
            }
            if (RegExp(/^\.?\d+\.?\d{0,2}$/).test(input) && inputFloat >= 0 && inputFloat <= 999.99 || input === '') {
                if (RegExp(/^((\d{0,3}|999.99)(\.\d{0,2})?)$/).test(input)) {
                    return inputFloat;
                } else {
                    input = input.replace(/^0+/, '');
                    ngModel.$setViewValue(input);
                    ngModel.$render();
                    return input;
                }
            } else {
                if (input.indexOf('..') > -1) {
                    ngModel.$setViewValue(oldValue + '.');
                } else {
                    ngModel.$setViewValue(oldValue || '');
                }
                ngModel.$render();
                return oldValue;
            }
        };

        var formatPercentage = function(val) {
            if (val && !isNaN(val)) {
                var str = String(val).split('.');
                str[0] = str[0] || '0';
                str[1] = str[1] || '00';
                val = str[0] + '.' + (str[1].length == 1 ? str[1] + '0' : str[1]) + ' %';
                return val;
            }
            return '0.00 %';
        };

        ngModel.$parsers.push(parsePercentage);
        ngModel.$formatters.push(formatPercentage);

        element.bind('blur', function() {
            if (!isNaN(ngModel.$modelValue) && parseFloat(ngModel.$modelValue) !== 0) {
                element.val(formatPercentage(ngModel.$modelValue));
            } else {
                element.val(formatPercentage(0));
                ngModel.$setViewValue(0);
                scope.$apply();
            }
        });
        element.bind('focus', function() {
            if (!isNaN(ngModel.$modelValue) && parseFloat(ngModel.$modelValue) !== 0) {
                element.val(ngModel.$modelValue);
            } else {
                element.val(null);
            }
        });
    };

    return {
        require: 'ngModel',
        restrict: 'A',
        link: link
    }
});
myApp.directive('hsnSac', function() {
    var link = function(scope, element, attrs, ngModel) {
        ngModel.$parsers.push(function(input) {
            if (input == undefined)
                return '';

            var cleanInputValue = input.replace(/[^\d]/gi, '');
            cleanInputValue = cleanInputValue.length > 8 ? cleanInputValue.slice(0, -1) : cleanInputValue;

            if (cleanInputValue != input) {
                ngModel.$setViewValue(cleanInputValue);
                ngModel.$render();
            }
            if (cleanInputValue.length < 2) {
                return '';
            }
            return cleanInputValue;
        });
    }

    return {
        require: 'ngModel',
        restrict: 'A',
        link: link
    }
});

myApp.directive('noSpecialChar', function() {
    var link = function(scope, element, attrs, modelCtrl) {
        modelCtrl.$parsers.push(function(inputValue) {
            if (inputValue == undefined)
                return ''
            var cleanInputValue = inputValue.replace(/[^\w\s]/gi, '');
            if (cleanInputValue != inputValue) {
                modelCtrl.$setViewValue(cleanInputValue);
                modelCtrl.$render();
            }
            return cleanInputValue;
        });
    };

    return {
        require: 'ngModel',
        restrict: 'A',
        link: link
    }
});


myApp.directive('totalfire', [function() {

    return {
        restrict: 'A',
        link: function($scope, iElm, iAttrs, controller) {

            (iElm).on('keyup mouseleave', function() {
                $scope.addTotal();
                $scope.updateTotalAmount();

            });
        }
    };
}]);
myApp.directive("readjson", [function() {
    return {
        scope: {
            readjson: "="
        },
        link: function(scope, element, attributes) {
            element.bind("change", function(changeEvent) {
                scope.readjson = null;
                var reader = new FileReader();
                reader.onload = function(loadEvent) {
                    scope.$apply(function() {
                        try {
                            scope.readjson = JSON.parse(loadEvent.target.result);
                        } catch (e) {
                            console.log("Exception occured while uploading file, excpetion is " + e);
                            return '';
                        }
                    });
                }
                reader.readAsText(changeEvent.target.files[0]);
            });
        }
    }
}]);


myApp.directive('jsTree', ['$http', function($http) {

    var treeDir = {
        restrict: 'EA',
        fetchResource: function(url, cb) {
            return $http.get(url).then(function(data) {
                if (cb) cb(data.data);
            });
        },

        managePlugins: function(s, e, a, config) {
            if (a.treePlugins) {
                config.plugins = a.treePlugins.split(',');
                config.core = config.core || {};
                config.core.check_callback = config.core.check_callback || true;

                if (config.plugins.indexOf('state') >= 0) {
                    config.state = config.state || {};
                    config.state.key = a.treeStateKey;
                }

                if (config.plugins.indexOf('search') >= 0) {
                    var to = false;
                    if (e.next().attr('class') !== 'ng-tree-search') {
                        e.after('<input type="text" placeholder="Search Tree" class="ng-tree-search"/>')
                            .next()
                            .on('keyup', function(ev) {
                                if (to) {
                                    clearTimeout(to);
                                }
                                to = setTimeout(function() {
                                    treeDir.tree.jstree(true).search(ev.target.value);
                                }, 250);
                            });
                    }
                }

                if (config.plugins.indexOf('checkbox') >= 0) {
                    config.checkbox = config.checkbox || {};
                    config.checkbox.keep_selected_style = false;
                }

                if (config.plugins.indexOf('contextmenu') >= 0) {
                    if (a.treeContextmenu) {
                        config.contextmenu = s[a.treeContextmenu];
                    }
                }

                if (config.plugins.indexOf('types') >= 0) {
                    if (a.treeTypes) {
                        config.types = s[a.treeTypes];
                    }
                }

                if (config.plugins.indexOf('dnd') >= 0) {
                    if (a.treeDnd) {
                        config.dnd = s[a.treeDnd];
                    }
                }
            }
            return config;
        },
        manageEvents: function(s, e, a) {
            if (a.treeEvents) {
                var evMap = a.treeEvents.split(';');
                for (var i = 0; i < evMap.length; i++) {
                    if (evMap[i].length > 0) {
                        // plugins could have events with suffixes other than '.jstree'
                        var evt = evMap[i].split(':')[0];
                        if (evt.indexOf('.') < 0) {
                            evt = evt + '.jstree';
                        }
                        var cb = evMap[i].split(':')[1];
                        treeDir.tree.on(evt, s[cb]);
                    }
                }
            }
        },
        link: function(s, e, a) { // scope, element, attribute \O/
            $(function() {
                var config = {};

                // users can define 'core'
                config.core = {};
                if (a.treeCore) {
                    config.core = $.extend(config.core, s[a.treeCore]);
                }

                // clean Case
                a.treeData = a.treeData ? a.treeData.toLowerCase() : '';
                a.treeSrc = a.treeSrc ? a.treeSrc.toLowerCase() : '';

                if (a.treeData == 'html') {
                    treeDir.fetchResource(a.treeSrc, function(data) {
                        e.html(data);
                        treeDir.init(s, e, a, config);
                    });
                } else if (a.treeData == 'json') {
                    treeDir.fetchResource(a.treeSrc, function(data) {
                        config.core.data = data;
                        treeDir.init(s, e, a, config);
                    });
                } else if (a.treeData == 'scope') {
                    s.$watch(a.treeModel, function(n, o) {
                        if (n) {
                            config.core.data = s[a.treeModel];
                            $(e).jstree('destroy');
                            treeDir.init(s, e, a, config);
                        }
                    }, true);
                    // Trigger it initally
                    // Fix issue #13
                    config.core.data = s[a.treeModel];
                    treeDir.init(s, e, a, config);
                } else if (a.treeAjax) {
                    config.core.data = {
                        'url': a.treeAjax,
                        'data': function(node) {
                            return {
                                'id': node.id != '#' ? node.id : 1
                            };
                        }
                    };
                    treeDir.init(s, e, a, config);
                }
            });

        },
        init: function(s, e, a, config) {
            treeDir.managePlugins(s, e, a, config);
            this.tree = $(e).jstree(config);
            treeDir.manageEvents(s, e, a);
        }
    };

    return treeDir;

}]);
myApp.filter('to_trusted', ['$sce', function($sce) {
    return function(text) {
        return $sce.trustAsHtml(text);
    };
}]);
myApp.directive('highlight', function() {
    var component = function(scope, element, attrs) {

        if (!attrs.highlightClass) {
            attrs.highlightClass = 'text-highlight';
        }

        var replacer = function(match, item) {
            return '<span class="' + attrs.highlightClass + '">' + match + '</span>';
        }
        var tokenize = function(keywords) {
            keywords = keywords.replace(new RegExp(',$', 'g'), '').split(',');
            var i;
            var l = keywords.length;
            for (i = 0; i < l; i++) {
                keywords[i] = keywords[i].replace(new RegExp('^ | $', 'g'), '');
            }
            return keywords;
        }

        scope.$watch('keywords', function() {
            //console.log("scope.keywords",scope.keywords);
            if (!scope.keywords || scope.keywords == '') {
                element.html(scope.highlight);
                return false;
            }


            var tokenized = tokenize(scope.keywords);
            var regex = new RegExp(tokenized.join('|'), 'gmi');

            //console.log("regex",regex);

            // Find the words
            var html = scope.highlight.replace(regex, replacer);

            element.html(html);
        });
    }
    return {
        link: component,
        replace: false,
        scope: {
            highlight: '=',
            keywords: '='
        }
    };
});

myApp.directive('dropdownBtn', function(ajax, $rootScope) {
    return {
        restrict: "E",
        scope: {
            btnName: "@",
            callBack: "&",
            url: '@',
            params: '=',
            clickedValue: "=",
            option: '='
        },
        link: function(scope, element, attrs) {
            scope.options = [];
            scope.toggle = function() {
                scope.showContent = !scope.showContent;
            };
            scope.buttonClick = function(a) {
                scope.clickedValue = scope.options[a];
                scope.callBack({
                    type: a
                });
            };
            if (scope.option)
                scope.options = scope.option;
            else
                ajax.post(scope.url, scope.params).then(function(response) {
                    scope.options = response;
                    !scope.$$phase && scope.$apply();
                });
            window.onclick = function(event) {
                if (!event.target.matches('.dropbtn') && !event.target.matches('.dropdwnSpan')) {
                    var dropdowns = document.getElementsByClassName("dropdown-content");
                    var i;
                    for (i = 0; i < dropdowns.length; i++) {
                        var openDropdown = dropdowns[i];
                        if (openDropdown.classList.contains('show')) {
                            openDropdown.classList.remove('show');
                        }
                    }
                }
            };
        },
        template: '<div class="dropdowngrp"><button ng-click="toggle()" class="btn btn-primary dropbtn"><span class="dropdwnSpan" ng-bind="btnName"></span>&nbsp;<span class="caret dropdwnSpan"></span></button><div id="myDropdown" class="dropdown-content" ng-class="{\'show\': showContent}"><a role="button" ng-repeat="(key,value) in options" ng-click="buttonClick(key)" ng-bind="value"></a></div></div>'
    };
});
myApp.directive('downloadDoc', function() {
    return {
        restrict: 'A',
        scope: {
            url: '=',
            hashkey: '=',
            arn: '=',
            mod: '='
        },
        link: function(scope, ele, attr) {
            var eventName = attr.evetName || 'click';
            ele.on(eventName, function() {
                var isIE = false;
                if (navigator.userAgent.indexOf('Trident/') != '-1') {
                    isIE = true;
                }

                //Cheking if IE browser then create element "a"
                if (isIE) {
                    var referLink = document.createElement('a');
                    referLink.href = scope.url + scope.hashkey;
                    referLink.target = "_blank";
                    referLink.click();
                } else {
                    open(scope.url + scope.hashkey + '&arn=' + scope.arn + '&mod=' + scope.mod, '_blank');
                }
            });
        }
    };
});

myApp.directive('downloadDocSecure', function() {
    return {
        restrict: 'A',
        scope: {
            url: '=',
            hashkey: '=',
            arn: '=',
            ekey: '=',
            mod: '='
        },
        link: function(scope, ele, attr) {
            var eventName = attr.evetName || 'click';
            ele.on(eventName, function() {
                var isIE = false;
                if (navigator.userAgent.indexOf('Trident/') != '-1') {
                    isIE = true;
                }

                //Cheking if IE browser then create element "a"
                if (isIE) {
                    var referLink = document.createElement('a');
                    if (scope.mod != undefined && scope.mod != '') {
                        referLink.href = scope.url + scope.hashkey + '&arn=' + scope.arn + '&eh=' + scope.ekey + '&mod=' + scope.mod;
                    } else if ((scope.arn != undefined && scope.arn != '') && (scope.ekey != undefined && scope.ekey != '')) {
                        referLink.href = scope.url + scope.hashkey + '&arn=' + scope.arn + '&eh=' + scope.ekey;
                    } else if (scope.arn != undefined && scope.arn != '') {
                        referLink.href = scope.url + scope.hashkey + '&arn=' + scope.arn;
                    } else {
                        referLink.href = scope.url + scope.hashkey;
                    }
                    referLink.target = "_blank";
                    referLink.click();
                } else {
                    if (scope.mod != undefined && scope.mod != '') {
                        open(scope.url + scope.hashkey + '&arn=' + scope.arn + '&eh=' + scope.ekey + '&mod=' + scope.mod, '_blank')
                    } else if ((scope.arn != undefined && scope.arn != '') && (scope.ekey != undefined && scope.ekey != '')) {
                        open(scope.url + scope.hashkey + '&arn=' + scope.arn + '&eh=' + scope.ekey, '_blank')
                    } else if (scope.arn != undefined && scope.arn != '') {
                        open(scope.url + scope.hashkey + '&arn=' + scope.arn, '_blank')
                    } else {
                        open(scope.url + scope.hashkey)
                    }

                }
            });
        }
    };
});

myApp.directive('timepickerfull', function() {
    return {
        require: '?ngModel',
        scope: {
            "minDays": "=",
            "maxDays": "="
        },
        link: function(scope, element, attrs, ctrl) {
            $(element).datetimepicker({
                format: "DD/MM/YYYY HH:mm:ss",
                icons: {
                    time: "fa fa-clock-o",
                    date: "fa fa-calendar",
                    up: "fa fa-arrow-up",
                    down: "fa fa-arrow-down",
                    next: 'fa fa-angle-right',
                    previous: 'fa fa-angle-left'
                },
                minDate: moment().subtract(scope.minDays, 'days').millisecond(0).second(0).minute(0).hour(0),
                maxDate: moment().add(scope.maxDays, 'days').second(59).minute(59).hour(23)
            });
            element.on("paste", function(e) {
                e.preventDefault();
            })
            element.on('dp.change', function(event) {
                scope.$apply(function() {
                    ctrl.$setViewValue($(event.target).val());
                });
            });
            element.on('blur', function(event) {
                scope.$apply(function() {
                    ctrl.$setViewValue($(event.target).val());
                });
            });
        }
    };
});
myApp.directive('attachStak', ['ajax', '$compile', '$timeout', 'utilFunctions', '$filter', 'FormSubmitter', function(ajax, $compile, $timeout, utilFunctions, $filter, FormSubmitter) {

    function link(scope, elem, attrs) {
        scope.submit = function() {
            if (scope.submitCk()) {
                //checking form completion
                scope.callStak();
            }
        };
        // scope.stakDisableMsg = "To file using STAK, Register on STAK APP mobile application and activate it from my profile section on GST Portal";
        //changing button label
        if (scope.formvalue) {
            scope.stakBtnValue = "File with Stak";
        } else {
            scope.stakBtnValue = "File with Stak";
        }

        scope.setErr = function(msg, type) {
            switch (type) {
                case "error":
                    scope.errtype = "danger";
                    break;
                case "warning":
                    scope.errtype = "warning";
                    break;
                case "success":
                    scope.errtype = "success";
                    break;
            }
            if (msg == "") {
                delete scope.err;
            } else {
                scope.err = msg;
            }
        };
        scope.validateStak = true;
        scope.checktOtp = function() {

            if (scope.totp.length == '6') {
                scope.validateStak = false;
            } else {
                scope.validateStak = true;
            }
        }
        scope.verifyStak = function() {
            if (!scope.totp || scope.totp == '') {
                scope.setErr("Please enter OTP", 'error');
                return;
            } else if (!/^\d*\.?\d*$/.test(scope.totp)) {
                scope.setErr("Invalid OTP entered", 'error');
                return;
            } else {
                scope.setErr("");
            }

            ajax.post(scope.signUrl, {
                "tOtp": scope.totp,
                "returnType": scope.formType,
                "pan": scope.pan,
                "deviceId": scope.deviceid,
                "mobileNum": scope.mobileno,
                "uuid": scope.uuid,
                "gstin": scope.gstin

            }, {}, function() {
                scope.setErr("Please wait, validating OTP..", 'warning');
            }).then(function(resp) {
                if (resp.status_cd == "0") {
                    if (resp.error.error_cd == "STAK_ER_12") {
                        scope.setErr('The STAK you have entered is incorrect or expired. ' + resp.error.message + ' You shall be blocked for the day thereafter.', 'error');
                    } else if (resp.error.error_cd == "1001") {
                        scope.setErr('Internal Server Error.', 'error');
                    } else if (resp.error.error_cd == "1002" || resp.error.error_cd == "STAK_ER_1009") {
                        scope.setErr('This mobile number is not activated for STAK. Kindly activate it from My Profile section in GST Portal.', 'error');
                    } else if (resp.error.error_cd == "1004") {
                        scope.setErr('This mobile number is not activated for STAK. Kindly activate it from My Profile section in GST Portal.', 'error');
                    } else if (resp.error.error_cd == "1005") {
                        scope.setErr('The device id has been changed. Please deactivate the existing device and activate AS again to refresh the latest device id.', 'error');
                    } else if (resp.error.error_cd == "1010") {
                        scope.setErr('Due to 5 incorrect attempts, you have been blocked to use the STAK verification for the day. Kindly use EVC/ DSC for verification.', 'error');
                        scope.validateStak = true;
                    } else {
                        scope.reset();
                        scope.setErr("Unable to submit form. Please try again.", 'error');
                    }

                }
                // else if (resp.stscd == "1" || resp.stscd == "SUCCESS") {
                //     scope.reset();
                //     scope.callBack({
                //         'data': resp
                //     });
                // } 
                else {
                    scope.reset();
                    //resp = { errorCd: "DSCEVC502", stscd: "0", message: "Your OTP is expired please try again" };
                    scope.callBack({
                        'data': resp
                    });
                }
            }, function() {
                scope.reset();
                scope.setErr("Unable to submit form. Please try again.", 'error');
            })
        };

        scope.reset = function() {
            scope.totp = "";
            $("#otpPrompt1").modal('hide');
            $(".modal-backdrop").remove();
        };

        $("#otpinput1").keypress(function(e) {
            e.stopPropagation();
        });
        $("#otpinput1").keydown(function(e) {
            e.stopPropagation();
        });

        scope.callStak = function() {
            scope.validateStak = true;
            if (scope.deviceid) {
                scope.deviceID = scope.deviceid.substr(0, 2) + utilFunctions.maskString(scope.deviceid.substr(2, scope.deviceid.length - 2), 'prepend') + scope.deviceid.substr(scope.deviceid.length - 2, scope.deviceid.length);
            }
            if (scope.mobileno) {
                scope.mobile = scope.mobileno.substr(0, 2) + utilFunctions.maskString(scope.mobileno.substr(2, 6), 'prepend') + scope.mobileno.substr(8, 10);
            }
            $timeout(function() {
                $("#otpinput1").focus();
            }, 400);
            $("#otpPrompt1").modal({
                show: true,
                backdrop: 'static'
            });
            if (scope.deviceid == "undefined" || scope.deviceid == "null" || scope.mobileno == "undefined" || scope.mobileno == "null") {

            } else {
                scope.setErr("Enter the six-digit STAK key available on your STAK mobile application installed on device id " + scope.deviceID + " with mobile number " + scope.mobile + ".", 'success');
            }
        };


    }
    return {
        restrict: 'A',
        scope: {
            "signUrl": "@",
            "rPayload": "@",
            "callBack": "&",
            "submitCk": "&",
            "formType": "@",
            "tranId": "@",
            "username": "@",
            "mobileno": "@",
            "stCode": "@",
            "uuid": "@",
            "userBlkStatus": "@",
            "deviceid": "@",
            "formvalue": "@",
            "pan": "@",
            "gstin": "@",
            "disablestak": "@",
            "captchaValue": "=",
            "hovermsg": "@"

        },
        compile: function(tElement) {
            return link;
        },

        template: function(ele, attrs, scope) {
            return "<button type='button' title = \"{{disablestak == 'true' ? hovermsg : ''}}\" data-ng-disabled = \"disablestak == 'true'\" class='btn btn-primary' data-ng-click='submit()'>{{stakBtnValue}}</button><div id='otpPrompt1' class='modal fade text-left' role='dialog'><div class='modal-dialog'><div class='modal-content'><div class='modal-header'><h4 class='modal-title'>STAK Verification</h4></div><div class='modal-body'><div class='alert alert-{{errtype}} rowtp-mar' data-ng-if='err'><p data-ng-bind='err'></p></div><label class='reg m-cir'>Enter STAK</label><form novalidate><input type='password' name='totp' id='otpinput1' class='form-control upper-input' data-capitalize='' data-ng-model='totp' maxlength='6' data-ng-change = 'checktOtp()' autofocus></form></div><div class='modal-footer'><button type='button' class='btn btn-default' data-ng-click='reset()'>Cancel</button><button type='button' data-ng-click='verifyStak()' data-ng-disabled = 'validateStak' class='btn btn-primary'>Validate STAK</button> </div><div class='row'style='padding: 15px;margin-top: -25px !important;' ><div class='col-sm-12 xs-12'></div></div></div></div></div>";
        }
    };
}]);